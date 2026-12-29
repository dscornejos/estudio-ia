import { EmptyState, linkBtn, ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isUuid } from "@/lib/material/api";
import { HIGHLIGHT_COLUMNS, type Highlight } from "@/lib/reader/types";
import { sessionOrRedirect } from "../../../session";
import { Reader } from "./reader";

export const metadata: Metadata = { title: "Leer · Estudiora" };

type Props = PageProps<"/estudio/[cursoId]/archivos/[uploadId]">;

async function Body({ params, searchParams }: Props) {
  const { cursoId, uploadId } = await params;
  if (!isUuid(cursoId) || !isUuid(uploadId)) notFound();
  const asked = Number((await searchParams).page);
  const sb = await sessionOrRedirect();
  const [upload, position, highlights] = await Promise.all([
    sb.from("uploads").select("file_name, status, pages, mime, bytes").eq("id", uploadId).eq("course_id", cursoId).maybeSingle(),
    sb.from("reading_positions").select("page").eq("upload_id", uploadId).maybeSingle(),
    sb.from("highlights").select(HIGHLIGHT_COLUMNS).eq("upload_id", uploadId).order("page").order("start_at").limit(1000),
  ]);
  if (upload.error) throw new Error("No se pudo abrir el archivo");
  if (!upload.data) notFound();
  const { file_name, status, pages, mime, bytes } = upload.data;
  const back = <Link href={`/estudio/${cursoId}/material`} className={linkBtn}>Volver al material</Link>;
  if (status !== "listo" || !pages) {
    return <EmptyState title="Este archivo todavía no se puede leer" action={back}>Cuando termine de procesarse podrás leerlo y subrayarlo aquí.</EmptyState>;
  }
  const inRange = (p: number) => Number.isInteger(p) && p >= 1 && p <= pages;
  const saved = position.data?.page as number | undefined;
  const page = inRange(asked) ? asked : saved && inRange(saved) ? saved : 1;
  return (
    <>
      <div className="flex flex-col items-start gap-1.5">
        <Link href={`/estudio/${cursoId}/material`} className={`${linkBtn} inline-flex min-h-9 items-center`}>Volver al material</Link>
        <h2 className="line-clamp-2 font-serif text-xl font-semibold [overflow-wrap:anywhere] sm:text-2xl">{file_name}</h2>
      </div>
      <Reader
        key={`${uploadId}-${page}`}
        courseId={cursoId}
        uploadId={uploadId}
        firstPage={page}
        resumed={!inRange(asked) && page > 1}
        total={pages}
        bytes={bytes}
        isPdf={mime === "application/pdf"}
        initial={(highlights.data ?? []) as Highlight[]}
        listFailed={highlights.error !== null}
      />
    </>
  );
}

export default function Page(props: Props) {
  return (
    <section className="flex flex-col gap-4 sm:gap-5">
      <Suspense fallback={<ListSkeleton label="Cargando el texto…" />}>
        <Body params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
