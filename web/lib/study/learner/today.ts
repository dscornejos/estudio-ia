/** "Qué toca hoy" según lo que la app aprendió del estudiante. Reglas puras. */
import { TECHNIQUES, techniqueHref } from "../techniques";
import type { TodayAction } from "../today";
import type { Bucket, Profile } from "./profile";
import type { Recommendation } from "./recommend";

const NOW_IS_BEST: Record<Bucket, string> = {
  madrugada: "De madrugada es cuando mejor te va: aprovecha.",
  manana: "Por la mañana es cuando mejor te va: aprovecha.",
  tarde: "Por la tarde es cuando mejor te va: aprovecha.",
  noche: "Por la noche es cuando mejor te va: aprovecha.",
};

/**
 * Con repasos pendientes, dice por dónde empiezan y qué hacer después. Sin pendientes, cambia la práctica
 * genérica por la técnica que más conviene. Sin datos suficientes, deja la acción como estaba.
 */
export function personalizeToday(action: TodayAction, input: { due: number; cards: number; courseName: string; profile: Profile; recommendations: Recommendation[]; bestTime: Bucket | null; now: Bucket }): TodayAction {
  const { due, cards, courseName, profile, recommendations, bestTime, now } = input;
  if (cards === 0) return action;
  const rec = recommendations[0];
  const name = rec && TECHNIQUES[rec.techniqueId].name;
  const href = rec && techniqueHref(action.courseId, rec.techniqueId, rec.topicId);
  const about = rec?.topicName ? ` de «${rec.topicName}»` : "";
  const time = bestTime === now ? ` ${NOW_IS_BEST[now]}` : "";
  if (due === 0) {
    return rec ? { ...action, title: `${name}${about || ` de ${courseName}`}`, why: `Vas al día con tus repasos. ${rec.why}${time}`, href, cta: "Empezar" } : { ...action, why: `${action.why}${time}` };
  }
  const fast = profile.topics.find((t) => t.forgets === "rapido");
  return {
    ...action,
    why: `${fast ? `«${fast.name}» es lo que más rápido se te olvida. Primero salen las tarjetas en riesgo.` : action.why}${time}`,
    ...(rec ? { next: { label: `${name}${about}`, href } } : {}),
  };
}
