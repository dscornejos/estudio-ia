import { sourceLabel, type ApiSource } from "@/lib/generation/client";
import { readerHref } from "@/lib/reader/link";

export function SourceNote({ source, courseId }: { source: ApiSource | null; courseId?: string }) {
  if (!source) return null;
  const href = courseId && !("deleted" in source) && source.upload_id ? readerHref(courseId, source.upload_id, source.page ?? 1, source.quote) : null;
  return (
    <p className="text-sm">
      Fuente:{" "}
      {href ? (
        // Otra pestaña: aquí se perdería la corrección que se está leyendo.
        <a href={href} target="_blank" rel="noopener" className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
          <mark>{sourceLabel(source)}</mark><span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      ) : (
        <mark>{sourceLabel(source)}</mark>
      )}
      {!("deleted" in source) && source.quote && <q className="mt-1.5 block font-serif text-base italic">{source.quote}</q>}
    </p>
  );
}
