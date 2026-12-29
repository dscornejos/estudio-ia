"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { log } from "@/lib/log";
import { BUCKETS } from "@/lib/study/learner/profile";
import { sessionOrRedirect } from "../../session";

export type ActionResult = { error?: string };
const FAILED: ActionResult = { error: "No pudimos guardar el cambio. Inténtalo de nuevo." };

function done(event: string, error: { code?: string } | null): ActionResult {
  if (error) {
    log("error", { event, error_code: error.code });
    return FAILED;
  }
  // El perfil cambia repasos, plan y portada: se vuelve a calcular todo lo de estudio.
  revalidatePath("/estudio", "layout");
  return {};
}

const settingsSchema = z
  .object({ adapt_intervals: z.boolean(), adapt_practice: z.boolean(), adapt_session: z.boolean(), best_time: z.enum(BUCKETS).nullable() })
  .partial()
  .strict();

/** Qué puede cambiar la app y el momento del día corregido a mano. */
export async function saveSettings(input: z.input<typeof settingsSchema>): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return FAILED;
  const sb = await sessionOrRedirect();
  const { data } = await sb.auth.getUser();
  if (!data.user) return FAILED;
  const { error } = await sb.from("learner_settings").upsert({ owner_id: data.user.id, ...parsed.data, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
  return done("learner_settings_failed", error);
}

const topicSchema = z.object({ topicId: z.uuid(), choice: z.enum(["medido", "flojo", "dominado", "cero"]) });

/** Corregir un tema: manda sobre lo medido. "cero" olvida lo respondido hasta ahora en ese tema. */
export async function correctTopic(input: z.input<typeof topicSchema>): Promise<ActionResult> {
  const parsed = topicSchema.safeParse(input);
  if (!parsed.success) return FAILED;
  const { topicId, choice } = parsed.data;
  const sb = await sessionOrRedirect();
  const now = new Date().toISOString();
  const { error } = await sb.from("learner_topics").upsert(
    { topic_id: topicId, belief: choice === "flojo" || choice === "dominado" ? choice : null, ...(choice === "cero" ? { since: now } : {}), updated_at: now },
    { onConflict: "topic_id" },
  );
  return done("learner_topic_failed", error);
}

/** Borrar lo aprendido en todas las materias. */
export async function forgetAll(): Promise<ActionResult> {
  const sb = await sessionOrRedirect();
  const { error } = await sb.rpc("forget_learner");
  return done("learner_forget_failed", error);
}
