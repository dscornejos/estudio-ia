/** Indicación a la IA según cómo falla el estudiante. Frases fijas: nunca viaja texto libre ni cifras suyas. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { calibration, errorCauses, type Cause, type LearnerEvent } from "./profile";

export type LearnerHint = { cause: Cause | null; overconfident: boolean };

const CAUSE_PROMPT: Record<Cause, string> = {
  no_sabia: "suele fallar por no recordar el dato: refuerza las ideas base antes de los detalles",
  confundi: "suele confundir conceptos parecidos: contrástalos y señala qué los distingue",
  procedimiento: "suele fallar en el procedimiento: haz explícito cada paso y por qué se da",
  distraccion: "suele fallar por leer rápido: incluye condiciones o unidades que haya que leer con cuidado",
};

export function hintPrompt(h: LearnerHint | null | undefined): string {
  if (!h) return "";
  const parts = [h.cause ? CAUSE_PROMPT[h.cause] : "", h.overconfident ? "a veces está seguro de ideas equivocadas: aborda los errores comunes" : ""].filter(Boolean);
  return parts.length ? `El estudiante ${parts.join("; ")}. Las reglas de cita mandan sobre esto.\n` : "";
}

/** Con la clave de servicio (worker): filtra siempre por dueño. null si lo apagó, faltan datos o falla. */
export async function learnerHint(db: SupabaseClient, ownerId: string, courseId: string): Promise<LearnerHint | null> {
  const [settings, events] = await Promise.all([
    db.from("learner_settings").select("adapt_practice").eq("owner_id", ownerId).maybeSingle(),
    db
      .from("learner_events")
      .select("course_id, topic_id, kind, score, at, confidence, cause, difficulty")
      .eq("owner_id", ownerId)
      .eq("course_id", courseId)
      .in("kind", ["practica", "simulacro"])
      .order("at", { ascending: false })
      .limit(300),
  ]);
  if (settings.error || events.error || settings.data?.adapt_practice === false) return null;
  const rows = ((events.data ?? []) as LearnerEvent[]).map((e) => ({ ...e, score: Number(e.score) }));
  const [causes, calib] = [errorCauses(rows), calibration(rows)];
  const hint = { cause: causes.known ? causes.value.main : null, overconfident: calib.known && calib.value.verdict === "confiado" };
  return hint.cause || hint.overconfident ? hint : null;
}
