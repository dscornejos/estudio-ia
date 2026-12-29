import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { btnSecondary, card, EmptyState, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { isUuid } from "@/lib/material/api";
import { readable } from "@/lib/reader/anchor";
import { highlightHref } from "@/lib/reader/link";
import { HIGHLIGHT_KINDS, KIND_LABEL, type HighlightKind } from "@/lib/reader/types";
import { sessionOrRedirect } from "../../session";

export const metadata: Metadata = { title: "Subrayados · Estudiora" };

type Props = PageProps<"/estudio/[cursoId]/subrayados">;
type Row = { id: string; upload_id: string; page: number; kind: HighlightKind; quote: string; note: string; card_item_id: string | null; uploads: { file_name: string } | null };

const LIMIT = 500;
const FILTER_LABEL: Record<HighlightKind, string> = { importante: "Importantes", dato: "Para memorizar", duda: "Dudas" };

async function Body({ params, searchParams }: Props) {
  const { cursoId } = await params;
  if (!isUuid(cursoId)) notFound();
  const tipo = (await searchParams).tipo;
  const kind = HIGHLIGHT_KINDS.find((k) => k === tipo) ?? null;
  const sb = await sessionOrRedirect();
  let q = sb
    .from("highlights")
    .select("id, upload_id, page, kind, quote, note, card_item_id, uploads(file_name)")
    .eq("course_id", cursoId)
    .order("upload_id")
    .order("page")
    .order("start_at")
    .limit(LIMIT);
  if (kind) q = q.eq("kind", kind);
  const [{ data, error }, any] = await Promise.all([q, sb.from("highlights").select("id", { count: "exact", head: true }).eq("course_id", cursoId)]);
  if (error) throw new Error("No se pudieron cargar los subrayados");
  const rows = data as unknown as Row[];
  if (!any.count) {
    return (
      <EmptyState title="Todavía no subrayaste nada" action={<Link href={`/estudio/${cursoId}/material`} className={btnSecondary}>Ir al material</Link>}>
        Abre un archivo, selecciona un fragmento y márcalo. Aquí verás juntos tus subrayados y notas.
      </EmptyState>
    );
  }
  const files = [...Map.groupBy(rows, (r) => r.upload_id)].sort((a, b) => (a[1][0].uploads?.file_name ?? "").localeCompare(b[1][0].uploads?.file_name ?? "", "es"));
  return (
    <>
      <nav aria-label="Filtrar subrayados" className="flex flex-wrap gap-2">
        {[null, ...HIGHLIGHT_KINDS].map((k) => (
          <Link key={k ?? "todos"} href={k ? `?tipo=${k}` : "?"} replace aria-current={k === kind ? "true" : undefined} className={`${btnSecondary} px-4! aria-[current]:border-blue-700 aria-[current]:text-blue-700 aria-[current]:ring-1 aria-[current]:ring-blue-700 dark:aria-[current]:border-blue-300 dark:aria-[current]:text-blue-300 dark:aria-[current]:ring-blue-300`}>
            {k ? FILTER_LABEL[k] : "Todos"}
          </Link>
        ))}
      </nav>
      {rows.length === 0 && <p className={muted}>No tienes subrayados de este tipo.</p>}
      {files.map(([id, list]) => (
        <section key={id} aria-labelledby={`f-${id}`} className="flex flex-col gap-3">
          <h3 id={`f-${id}`} className="font-serif text-lg font-semibold [overflow-wrap:anywhere]">{list[0].uploads?.file_name}</h3>
          <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
            {list.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 px-4 py-4 sm:px-5">
                <p className="font-serif text-lg leading-relaxed"><span className={`sub sub-${r.kind}`}>{readable(r.quote)}</span></p>
                {r.note && <p className="whitespace-pre-line">{r.note}</p>}
                <p className={`flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] ${muted}`}>
                  <span className="sr-only">{KIND_LABEL[r.kind]}.</span>
                  <Link href={highlightHref(cursoId, r.upload_id, r.page, r.id)} className={linkBtn}>Página {r.page}</Link>
                  {r.kind === "duda" && <Link href={`/estudio/${cursoId}/tutor?subrayado=${r.id}`} className={linkBtn}>Preguntar al tutor</Link>}
                  {r.card_item_id && <span>Con flashcard</span>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {rows.length === LIMIT && <p className={muted}>Se muestran los primeros {LIMIT}. Filtra por tipo para ver el resto.</p>}
    </>
  );
}

export default function Page(props: Props) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-6">
      <h2 id="t" className="text-2xl font-bold">Subrayados</h2>
      <Suspense fallback={<ListSkeleton label="Cargando tus subrayados…" />}>
        <Body params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
