/** Textos de la generación para la persona. Puros, sin red ni React. */

export type CardsResult = { created?: number; requested?: number; duplicates?: number; warnings?: string[] };

export function cardsMessage(r: CardsResult | null): string {
  const n = r?.created ?? 0;
  const dup = r?.duplicates ?? 0;
  const asked = r?.requested ?? n;
  if (n === 0) {
    return dup > 0
      ? "No hay tarjetas nuevas: lo que encontramos ya lo tenías. Sube más material para cubrir otros temas."
      : "No se crearon tarjetas nuevas: lo que queda en tu material ya está cubierto o no tiene frases que respalden una buena pregunta.";
  }
  if (r?.warnings?.includes("incompleto")) {
    return `Se crearon ${n} de las ${asked} tarjetas que pediste porque la IA dejó de responder. Pide más cuando quieras: seguirá con lo que falta.`;
  }
  const made = n === 1 ? "Se creó 1 tarjeta nueva" : `Se crearon ${n} tarjetas nuevas`;
  const skipped = dup > 0 ? ` (omitimos ${dup} muy ${dup === 1 ? "parecida" : "parecidas"} a otras)` : "";
  const short = n < asked * 0.8 ? ` Pediste ${asked}, pero esta parte de tu material no daba para más tarjetas buenas.` : "";
  return `${made}${skipped}.${short}`;
}

/** "mañana a las 03:10", en la hora de quien mira. */
export function resumeLabel(iso: string, now = new Date(), timeZone?: string): string {
  const at = new Date(iso);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(d);
  const time = new Intl.DateTimeFormat("es", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const days = Math.round((Date.parse(day(at)) - Date.parse(day(now))) / 86_400_000);
  const when = days <= 0 ? "hoy" : days === 1 ? "mañana" : `el ${new Intl.DateTimeFormat("es", { timeZone, weekday: "long" }).format(at)}`;
  return `${when} a las ${time}`;
}
