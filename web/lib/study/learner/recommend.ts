/** Qué técnica conviene ahora, en qué tema y por qué. Reglas puras sobre el perfil, sin IA. */
import { DOMAINS, type Domain } from "../core/methodology";
import { isAvailable, TECHNIQUES, type TechniqueCounts, type TechniqueId, type Trains } from "../techniques";
import type { LearnerEvent, Profile, TopicView } from "./profile";
import { pct } from "./labels";

export type Recommendation = { techniqueId: TechniqueId; topicId: string | null; topicName: string | null; why: string };
export type TechniqueSession = { technique: string; topic_id: string | null; created_at: string };

/** Respuestas mínimas en la materia para recomendar algo personal. */
export const MIN_ANSWERS = 8;
const WEEK = 7 * 86_400_000;
const MIN_SIDE = 3;
const MIN_SESSIONS = 3;

/**
 * Cuánto cambió el acierto en el tema la semana siguiente a cada técnica, frente a la anterior. Solo se
 * usa para comparar técnicas entre sí: casi todo mejora al estudiarlo, así que por sí solo no dice nada.
 */
export function techniqueGains(sessions: TechniqueSession[], events: LearnerEvent[]): Map<string, number> {
  const useful = events.filter((e) => e.kind !== "nueva" && e.topic_id).map((e) => ({ ...e, ms: Date.parse(e.at) }));
  const gains = new Map<string, number[]>();
  for (const s of sessions) {
    if (!s.topic_id) continue;
    const at = Date.parse(s.created_at);
    const own = useful.filter((e) => e.topic_id === s.topic_id);
    // Lo respondido durante la técnica no cuenta como resultado: por eso se empieza una hora después.
    const after = own.filter((e) => e.ms > at + 3_600_000 && e.ms <= at + WEEK);
    const before = own.filter((e) => e.ms < at - 3_600_000 && e.ms >= at - WEEK);
    if (after.length < MIN_SIDE || before.length < MIN_SIDE) continue;
    const avg = (l: typeof own) => l.reduce((n, e) => n + e.score, 0) / l.length;
    gains.set(s.technique, [...(gains.get(s.technique) ?? []), avg(after) - avg(before)]);
  }
  const solid = [...gains].filter(([, g]) => g.length >= MIN_SESSIONS).map(([k, g]) => [k, g.reduce((a, b) => a + b, 0) / g.length] as const);
  return solid.length < 2 ? new Map() : new Map(solid);
}

type Need = { weight: number; why: string };

/** Qué necesita entrenar, según lo que falla. Sin señal, no hay necesidad: no se rellena. */
function needs(p: Profile, weak: TopicView | null): Partial<Record<Trains, Need>> {
  const out: Partial<Record<Trains, Need>> = {};
  const add = (k: Trains, weight: number, why: string) => {
    const cur = out[k];
    if (!cur) out[k] = { weight, why };
    else out[k] = { weight: cur.weight + weight * 0.5, why: weight > cur.weight ? why : cur.why };
  };
  if (weak?.belief === "flojo") add("recordar", 1, `Marcaste «${weak.name}» como tema flojo.`);
  else if (weak && weak.measured !== null) add("recordar", 1, `En «${weak.name}» aciertas ${pct(weak.measured)}, tu tema más bajo.`);
  if (weak?.forgets === "rapido") add("recordar", 1.5, `«${weak.name}» se te olvida antes que lo normal.`);
  else if (p.memory.known && p.memory.value.factor <= 0.85) add("recordar", 1, "En esta materia olvidas antes que lo normal.");
  if (p.causes.known && p.causes.value.main) {
    const { main, counts, total } = p.causes.value;
    const share = counts[main] / total;
    const times = `${counts[main]} de tus ${total} fallos`;
    if (main === "no_sabia") add("recordar", 3 * share, `${times} fueron por no recordar el dato.`);
    if (main === "confundi") add("distinguir", 3 * share, `${times} fueron por confundir ideas parecidas.`);
    if (main === "procedimiento") add("aplicar", 3 * share, `${times} fueron en un paso del procedimiento.`);
  }
  const gap = p.recallVsApply;
  if (gap && gap.recall - gap.apply >= 0.15) add("aplicar", 1.5, `Recuerdas ${pct(gap.recall)} de tus tarjetas, pero en ejercicios aciertas ${pct(gap.apply)}.`);
  if (p.calibration.known && p.calibration.value.verdict === "confiado") add("comprender", 1.5, `Cuando dices estar seguro, aciertas ${pct(p.calibration.value.sure!)}: conviene comprobar lo que crees saber.`);
  return out;
}

/** Si la técnica tiene con qué trabajar en ese tema. Sin el dato por tema, se da por bueno. */
function hasMaterial(id: TechniqueId, topicId: string, byTopic: Map<string, TechniqueCounts> | undefined): boolean {
  if (!byTopic) return true;
  const c = byTopic.get(topicId);
  return !!c && isAvailable(TECHNIQUES[id], c);
}

export function recommendTechniques(input: {
  profile: Profile;
  domain: string | null | undefined;
  counts: TechniqueCounts;
  /** Material de cada tema: sin lo necesario en el tema flojo, la técnica se propone para toda la materia. */
  byTopic?: Map<string, TechniqueCounts>;
  gains?: Map<string, number>;
  limit?: number;
}): Recommendation[] {
  const { profile: p, counts, gains = new Map<string, number>() } = input;
  const corrected = p.topics.some((t) => t.belief === "flojo");
  if (p.answers < MIN_ANSWERS && !corrected) return [];
  const d = ((DOMAINS as readonly string[]).includes(input.domain ?? "") ? input.domain : "general") as Domain;
  const weak = p.topics.find((t) => t.state === "flojo") ?? p.topics.find((t) => t.forgets === "rapido" && t.state !== "dominado") ?? null;
  const need = needs(p, weak);
  if (Object.keys(need).length === 0) return [];
  const avgGain = gains.size ? [...gains.values()].reduce((a, b) => a + b, 0) / gains.size : 0;
  const maxMinutes = p.session.known ? p.session.value.dropsAfter : null;

  return Object.values(TECHNIQUES)
    // Las que parten de algo propio podrían llevar a una pantalla vacía.
    .filter((t) => !t.own && t.fit[d] > 0 && isAvailable(t, counts))
    .flatMap((t) => {
      const mixed = t.id === "sesion-mixta" || t.id === "repaso-expres";
      const topic = !mixed && weak && hasMaterial(t.id, weak.id, input.byTopic) ? weak : null;
      const elsewhere = !mixed && weak !== null && topic === null;
      // Si no se puede hacer en el tema flojo, tampoco se justifica con él.
      const hits = t.trains.map((k) => need[k]).filter((n): n is Need => !!n && !(elsewhere && n.why.includes(`«${weak.name}»`))).sort((a, b) => b.weight - a.weight);
      if (hits.length === 0) return [];
      const gain = gains.get(t.id);
      const worked = gain !== undefined ? Math.max(-0.3, Math.min(0.3, gain - avgGain)) : 0;
      // El encaje con la materia pesa, pero la necesidad manda; gastar IA o pasarse de su aguante resta.
      const score = hits.reduce((n, h) => n + h.weight, 0) + t.fit[d] * 0.4 + worked * 4 - (t.usesAi ? 0.5 : 0) - (maxMinutes !== null && t.minutes > maxMinutes ? 1 : 0) - (elsewhere ? 0.5 : 0);
      return [{ score, rec: { techniqueId: t.id, topicId: topic?.id ?? null, topicName: topic?.name ?? null, why: `${hits[0].why}${worked >= 0.05 ? " Y es de las que mejor te han funcionado." : ""}` } }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, input.limit ?? 3)
    .map((x) => x.rec);
}

export type WeekDay = { inDays: number; reviews: number; topic: { id: string; name: string } | null; technique: TechniqueId | null; exam: "manana" | "hoy" | null };

/**
 * Los próximos 7 días: repasos que vencen y un tema de foco por día. Los temas se reparten según lo
 * flojos que están y nunca dos días seguidos el mismo, si hay otro. Con el examen a la vista, el día
 * anterior queda para repaso general.
 */
export function weekPlan(input: { topics: TopicView[]; upcoming: { in_days: number; count: number }[]; recommendations: Recommendation[]; examDays: number | null; byTopic?: Map<string, TechniqueCounts> }): WeekDay[] {
  const pool = input.topics.filter((t) => t.strength !== null && t.state !== "dominado").map((t) => ({ t, weight: 1.05 - t.strength!, used: 0 }));
  const days: WeekDay[] = [];
  let last = "";
  const until = input.examDays === null ? 6 : Math.min(6, input.examDays);
  for (let d = 0; d <= until; d++) {
    const exam = input.examDays === d ? "hoy" : input.examDays === d + 1 ? "manana" : null;
    let topic: WeekDay["topic"] = null;
    let technique: TechniqueId | null = null;
    if (exam === null && pool.length) {
      const options = pool.length > 1 ? pool.filter((x) => x.t.id !== last) : pool;
      const pick = options.sort((a, b) => (b.weight / (b.used + 1)) - (a.weight / (a.used + 1)))[0];
      pick.used++;
      last = pick.t.id;
      topic = { id: pick.t.id, name: pick.t.name };
      // Las técnicas de un solo tema, rotando para no repetir siempre la misma.
      const single = input.recommendations.filter((r) => r.topicId !== null && hasMaterial(r.techniqueId, pick.t.id, input.byTopic));
      technique = single.length ? single[d % single.length].techniqueId : null;
    }
    days.push({ inDays: d, reviews: input.upcoming.find((u) => u.in_days === d)?.count ?? 0, topic, technique, exam });
  }
  return days;
}
