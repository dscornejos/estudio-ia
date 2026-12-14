import { ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CourseView } from "@/components/material/course-view";
import { requireSession } from "@/lib/auth/page-session";

export const metadata: Metadata = { title: "Material · Estudiora" };

async function Material({ params }: { params: Promise<{ cursoId: string }> }) {
  await requireSession();
  const { cursoId } = await params;
  return <CourseView courseId={cursoId} />;
}

export default function Page({ params }: PageProps<"/estudio/[cursoId]/material">) {
  return (
    <Suspense fallback={<ListSkeleton label="Cargando el material…" />}>
      <Material params={params} />
    </Suspense>
  );
}
