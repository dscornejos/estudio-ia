/** Próxima medianoche en la hora del Pacífico: cuando Gemini renueva las cuotas diarias (ai.google.dev/gemini-api/docs/rate-limits). */
export function nextPacificMidnight(now: Date): Date {
  const parts = (d: Date) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" })
        .formatToParts(d)
        .map((p) => [p.type, Number(p.value)]),
    );
  const today = parts(now);
  // La medianoche del Pacífico cae a las 07:00 UTC (verano) o a las 08:00 UTC (invierno).
  const summer = new Date(Date.UTC(today.year, today.month - 1, today.day + 1, 7));
  return parts(summer).hour === 0 ? summer : new Date(summer.getTime() + 3_600_000);
}
