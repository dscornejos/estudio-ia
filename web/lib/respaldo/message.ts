export type LastBackup = { at: string; files_pending: number };

/** Se hace uno al día: con más de dos días algo falla y conviene decirlo. */
const LATE_MS = 50 * 3_600_000;

export function backupMessage({ at, files_pending }: LastBackup, now = new Date()): { text: string; late: boolean } {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const when = new Date(at);
  const time = when.toLocaleTimeString("es-PE", { timeZone: "America/Lima", hour: "numeric", minute: "2-digit" });
  const long = when.toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "long" });
  const date = day(when) === day(now) ? "hoy" : day(when) === day(new Date(now.getTime() - 86_400_000)) ? "ayer" : `el ${long}`;
  if (now.getTime() - when.getTime() > LATE_MS) {
    return { late: true, text: `El último respaldo es del ${long}. Debería hacerse uno cada día, así que algo está fallando.` };
  }
  const files = files_pending === 0 ? "" : files_pending === 1 ? " Falta guardar 1 archivo." : ` Faltan guardar ${files_pending} archivos.`;
  return { late: false, text: `Tus materias, tarjetas, avances y archivos se guardan cifrados una vez al día. El último respaldo se hizo ${date} a las ${time}${time.endsWith(".") ? "" : "."}${files}` };
}
