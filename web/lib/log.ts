/**
 * Logs estructurados sin datos personales ni contenido (REQ-045).
 * Solo pasan los campos de la lista; el resto se descarta. Nunca correo, texto de archivos,
 * prompts ni respuestas de la IA.
 */
const ALLOWED_FIELDS = ["event", "user_id", "route", "status", "error_code", "duration_ms", "job_id"] as const;
type Field = (typeof ALLOWED_FIELDS)[number];
export type LogFields = Partial<Record<Field, string | number>> & Record<string, unknown>;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

export function sanitize(fields: LogFields): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const key of ALLOWED_FIELDS) {
    const value = fields[key];
    if (typeof value === "number") out[key] = value;
    else if (typeof value === "string") out[key] = value.replace(EMAIL, "[correo]").slice(0, 200);
  }
  return out;
}

export function log(level: "info" | "warn" | "error", fields: LogFields): void {
  const line = JSON.stringify({ level, at: new Date().toISOString(), ...sanitize(fields) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
