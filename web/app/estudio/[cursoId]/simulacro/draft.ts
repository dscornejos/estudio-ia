/**
 * Borrador de un simulacro en curso. Vive en este navegador: si se recarga la página o se cierra la
 * pestaña, se retoma con el tiempo que quede (el reloj es la hora de inicio que guarda el servidor).
 */
export type Draft = { answers: Record<string, string>; marked: string[] };

export const EMPTY_DRAFT: Draft = { answers: {}, marked: [] };
const key = (attemptId: string) => `estudiora:simulacro:${attemptId}`;

export function readDraft(attemptId: string): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(key(attemptId)) ?? "null") as Partial<Draft> | null;
    const answers = Object.fromEntries(Object.entries(d?.answers ?? {}).filter(([, v]) => typeof v === "string"));
    return { answers, marked: Array.isArray(d?.marked) ? d.marked.filter((m) => typeof m === "string") : [] };
  } catch {
    return EMPTY_DRAFT; // sin almacenamiento o dañado: se empieza en blanco
  }
}

export function saveDraft(attemptId: string, draft: Draft): void {
  try {
    localStorage.setItem(key(attemptId), JSON.stringify(draft));
  } catch {
    /* sin espacio o modo privado: el simulacro sigue, solo no se podrá retomar */
  }
}

export function clearDraft(attemptId: string): void {
  try {
    localStorage.removeItem(key(attemptId));
  } catch {
    /* nada que limpiar */
  }
}

type Attempt = { id: string; started_at: string; submitted_at: string | null };

/** Intento sin entregar al que aún le queda tiempo, y milisegundos que le quedan. */
export function openAttempt(attempts: Attempt[], limitMin: number, now: string): { id: string; leftMs: number } | null {
  for (const a of attempts) {
    const leftMs = Date.parse(a.started_at) + limitMin * 60_000 - Date.parse(now);
    if (!a.submitted_at && leftMs > 0) return { id: a.id, leftMs: Math.min(leftMs, limitMin * 60_000) };
  }
  return null;
}

/** Último intento sin entregar cuyo tiempo ya venció y que conserva respuestas en este navegador. */
export function expiredAttempt(attempts: Attempt[], limitMin: number, now: string, read = readDraft): { id: string; answered: number } | null {
  const late = attempts
    .filter((a) => !a.submitted_at && Date.parse(a.started_at) + limitMin * 60_000 <= Date.parse(now))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  for (const a of late) {
    const answered = Object.values(read(a.id).answers).filter((v) => v.trim() !== "").length;
    if (answered > 0) return { id: a.id, answered };
  }
  return null;
}
