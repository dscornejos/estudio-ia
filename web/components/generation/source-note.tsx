import { sourceLabel, type ApiSource } from "@/lib/generation/client";

export function SourceNote({ source }: { source: ApiSource | null }) {
  if (!source) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Fuente: <span className="font-medium">{sourceLabel(source)}</span>
      {!("deleted" in source) && source.quote && <q className="ml-2 italic">{source.quote}</q>}
    </p>
  );
}
