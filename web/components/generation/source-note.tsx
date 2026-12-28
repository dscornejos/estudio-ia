import { sourceLabel, type ApiSource } from "@/lib/generation/client";

export function SourceNote({ source, courseId }: { source: ApiSource | null; courseId?: string }) {
  if (!source) return null;
  const href = courseId && !("deleted" in source) && source.upload_id ? `/estudio/${courseId}/archivos/${source.upload_id}?page=${source.page ?? 1}` : null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Fuente:{" "}
      {href ? (
        // Otra pestaña: aquí se perdería la corrección que se está leyendo.
        <a href={href} target="_blank" rel="noopener" className="font-medium underline underline-offset-2">
          {sourceLabel(source)}<span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      ) : (
        <span className="font-medium">{sourceLabel(source)}</span>
      )}
      {!("deleted" in source) && source.quote && <q className="ml-2 italic">{source.quote}</q>}
    </p>
  );
}
