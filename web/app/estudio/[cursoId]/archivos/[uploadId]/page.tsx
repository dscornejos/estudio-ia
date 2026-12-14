import { ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "@/lib/auth/page-session";
import { TextViewer } from "./text-viewer";

export const metadata: Metadata = { title: "Texto extraído · Estudiora" };

async function Viewer({ params }: { params: Promise<{ cursoId: string; uploadId: string }> }) {
  await requireSession();
  const { cursoId, uploadId } = await params;
  return <TextViewer courseId={cursoId} uploadId={uploadId} />;
}

export default function Page({ params }: PageProps<"/estudio/[cursoId]/archivos/[uploadId]">) {
  return (
    <section className="flex flex-col gap-6">
      <Suspense fallback={<ListSkeleton label="Cargando el texto…" />}>
        <Viewer params={params} />
      </Suspense>
    </section>
  );
}
