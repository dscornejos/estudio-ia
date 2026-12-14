import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "../../../session";
import { TextViewer } from "./text-viewer";

export const metadata: Metadata = { title: "Texto extraído · Estudio IA" };

async function Viewer({ params }: { params: Promise<{ id: string; uploadId: string }> }) {
  await requireSession();
  const { id, uploadId } = await params;
  return <TextViewer courseId={id} uploadId={uploadId} />;
}

export default function Page({ params }: PageProps<"/materias/[id]/archivos/[uploadId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-16">
      <Suspense fallback={<p>Cargando el texto…</p>}>
        <Viewer params={params} />
      </Suspense>
    </main>
  );
}
