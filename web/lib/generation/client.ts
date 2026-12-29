/** Forma de los ítems y de la corrección tal como las devuelve la API (design_docs/api_contracts.md). */
export type ApiSource = { deleted: true } | { chunk_id: string | null; upload_id: string | null; file_name: string; page: number | null; quote: string | null };

export type ApiItem = {
  id: string;
  type: string;
  format: string;
  front: string;
  back: string | null;
  options: string[];
  solution_steps: string[];
  /** Nota por opción, en el orden de options; vacío si no hay. */
  option_notes: string[];
  /** 1 fácil, 2 media, 3 difícil. */
  difficulty: number | null;
  topic?: string | null;
  /** null en un simulacro sin entregar: la cita delataría la respuesta. */
  source: ApiSource | null;
  blocked: boolean;
};

export type ApiMockSummary = { id: string; title: string; time_limit_min: number; warnings: string[]; created_at: string };
export type ApiMock = ApiMockSummary & { questions: { position: number; points: number; item: ApiItem }[] };
export type ApiCorrection = {
  id: string;
  score: number | null;
  max_score: number | null;
  late: boolean;
  questions: { position: number; points: number; answer: string | null; correct: boolean | null; self: number | null; topic: string | null; item: ApiItem }[];
};

export type ApiAttempt = { id: string; started_at: string; submitted_at: string | null; score: number | null; max_score: number | null; late: boolean };
export type ApiError = { fails: number; recovering: boolean; due_at: string; due: boolean; /** La falló estando seguro. */ sure: boolean; item: ApiItem };
export type ApiPractice = {
  topics: { id: string; name: string; strength: number | null; answers: number }[];
  errors: { total: number; due: number };
  has_past_exam: boolean;
  /** Preguntas ya creadas: con 3 se arma un simulacro sin IA. */
  questions: number;
  /** Dificultad que le conviene según sus últimas respuestas; null sin datos o si la fijó en su cuenta. */
  level: { difficulty: "basico" | "intermedio" | "avanzado"; accuracy: number; answers: number } | null;
};
/** Autoevaluación: 0 no me salió, 0.5 a medias, 1 me salió. */
export type SelfScore = 0 | 0.5 | 1;

export const postJson = <T,>(url: string, body: unknown, method = "POST"): Promise<T> =>
  apiJson<T>(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const p = (await res.json().catch(() => null)) as { title?: string; detail?: string } | null;
    throw new Error([p?.title, p?.detail].filter(Boolean).join(". ") || "No se pudo cargar.");
  }
  return (await res.json()) as T;
}

/** Trabajo de generación activo de ese tipo, o null. Es una comodidad: si falla, se sigue sin retomar. */
export async function activeJob(courseId: string, kind: "plan" | "flashcards" | "exercises" | "mock" | "sheet"): Promise<string | null> {
  return apiJson<{ job_id: string | null }>(`/api/courses/${courseId}/jobs?kind=${kind}`)
    .then((r) => r.job_id)
    .catch(() => null);
}

/** Oculta o recupera un ítem que al estudiante no le sirve. */
export function setHidden(itemId: string, blocked: boolean): Promise<unknown> {
  return apiJson(`/api/study-items/${itemId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ blocked }) });
}

/** Texto de la cita: archivo y página, o aviso si el archivo se borró. */
export function sourceLabel(s: ApiSource): string {
  if ("deleted" in s) return "El archivo de origen se borró";
  return `${s.file_name || "Material"}${s.page ? `, página ${s.page}` : ""}`;
}
