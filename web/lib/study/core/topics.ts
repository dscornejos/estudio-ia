/** Temas de los ítems: etiqueta corta que propone el modelo, saneada y reutilizada entre generaciones. */

/** Tope de temas por curso: más fragmentaría el progreso. */
export const MAX_TOPICS = 30;
const MAX_TOPIC_CHARS = 60;

/** Etiqueta en una línea, sin etiquetas ni puntuación final; "" si no sirve. Es texto del modelo: solo dato. */
export function cleanTopic(raw: string | undefined): string {
  const t = (raw ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/[.:;,\s]+$/, "");
  if (t.length < 2 || t.length > MAX_TOPIC_CHARS) return "";
  return t[0].toLocaleUpperCase("es") + t.slice(1);
}

/** Clave para no duplicar "Antihipertensivos" y "antihipertensívos ". */
export function topicKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Temas nuevos por crear (sin repetir los existentes y respetando el tope), en orden de aparición. */
export function newTopics(names: string[], existing: string[]): string[] {
  const seen = new Set(existing.map(topicKey));
  const out: string[] = [];
  for (const n of names) {
    if (!n || seen.has(topicKey(n)) || existing.length + out.length >= MAX_TOPICS) continue;
    seen.add(topicKey(n));
    out.push(n);
  }
  return out;
}
