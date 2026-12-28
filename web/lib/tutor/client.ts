/** Forma de la API del tutor y textos de error para la interfaz. */
import { jobErrorMessage } from "@/components/study/generation";
import type { ApiSource } from "@/lib/generation/client";
import type { TutorMode, TutorReply } from "./types";

export type ApiCitation = Extract<ApiSource, { deleted: true }> | { upload_id: string; file_name: string; page: number; quote: string };
export type ApiTutorReply = Omit<TutorReply, "citations" | "look_at"> & {
  citations: ApiCitation[];
  look_at: { upload_id: string; page: number; file_name: string }[];
};
export type ApiTutorMessage = {
  id: string;
  role: "estudiante" | "tutor";
  mode: TutorMode;
  text: string | null;
  status: "pendiente" | "en_curso" | "hecho" | "error";
  error_code: string | null;
  card_saved: boolean;
  created_at: string;
  reply: ApiTutorReply | null;
};
export type ApiTutorThread = { id: string; course_id: string; item: ApiTutorItem | null; title: string; messages: ApiTutorMessage[] };
/** Tarjeta o pregunta desde la que se abrió la conversación. */
export type ApiTutorItem = { id: string; type: string; front: string };
export type ApiTutorSummary = { id: string; title: string; updated_at: string };

const ERRORS: Record<string, string> = {
  sin_texto: "Tu material no tiene texto que el tutor pueda leer. Sube apuntes o PDF con texto seleccionable.",
  llm_not_configured: "El tutor aún no está activado en este servidor.",
  llm_budget_exceeded: "Alcanzaste el tope mensual de uso de la IA. Se renueva el primer día del mes.",
  llm_refusal: "La IA no quiso responder a este mensaje. Prueba a plantearlo de otra forma.",
  llm_bad_output: "La respuesta de la IA llegó incompleta. Inténtalo de nuevo.",
  llm_truncated: "La respuesta salió demasiado larga. Prueba con una pregunta más concreta.",
  abandonado: "La respuesta se interrumpió. Inténtalo de nuevo.",
};
export function tutorErrorMessage(code: string | null): string {
  if (code && ERRORS[code]) return ERRORS[code];
  if (code && /^(llm_quota_day|llm_rate_limited|llm_unavailable|db_unavailable)$/.test(code)) return jobErrorMessage(code);
  return "El tutor no pudo responder. Inténtalo de nuevo en unos minutos.";
}

/** Enlace al tutor desde una tarjeta, un ejercicio o una pregunta corregida. */
export function tutorHref(courseId: string, itemId: string, chosen?: { options: string[]; answer: string | null }): string {
  const i = chosen?.answer ? chosen.options.indexOf(chosen.answer) : -1;
  return `/estudio/${courseId}/tutor?item=${itemId}${i >= 0 ? `&opcion=${i}` : ""}`;
}
