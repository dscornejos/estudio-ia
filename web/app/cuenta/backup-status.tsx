import { muted } from "@/components/study-ui";
import { backupMessage, type LastBackup } from "@/lib/respaldo/message";

export type { LastBackup };

/** Solo aparece donde hay respaldos (en la app publicada); en la computadora no se hacen. */
export function BackupStatus({ backup }: { backup: LastBackup | null }) {
  if (!backup) return null;
  const { text, late } = backupMessage(backup);
  return (
    <section aria-labelledby="respaldos" className="flex flex-col gap-4 border-t border-zinc-300 pt-7 dark:border-zinc-700">
      <h2 id="respaldos" className="text-xl font-bold">Respaldos</h2>
      <p className={late ? "font-medium" : muted}>{text}</p>
    </section>
  );
}
