import { sourceLabel, type ApiSource } from "@/lib/generation/client";

export function SourceNote({ source }: { source: ApiSource | null }) {
  if (!source) return null;
  return (
    <p className="text-sm">
      Fuente: <mark>{sourceLabel(source)}</mark>
      {!("deleted" in source) && source.quote && <q className="mt-1.5 block font-serif text-base italic">{source.quote}</q>}
    </p>
  );
}
