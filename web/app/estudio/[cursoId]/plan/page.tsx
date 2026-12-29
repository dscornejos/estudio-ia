import { ListSkeleton } from "@/components/study-ui";
import { NeedsMaterial } from "@/components/study/first-material";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "@/lib/auth/page-session";
import { ExamSection } from "./exam-section";
import { PlanView } from "./plan-view";
import { WeekPlan } from "./week-plan";

export const metadata: Metadata = { title: "Plan de estudio · Estudiora" };

async function Plan({ params }: { params: Promise<{ cursoId: string }> }) {
  await requireSession();
  const { cursoId } = await params;
  // El examen manda sobre lo demás: si hay fecha, qué toca hoy va antes que el método. La semana sale de las tarjetas: con las propias o importadas sirve aunque aún no haya material.
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={<ListSkeleton label="Cargando tu camino…" rows={2} />}>
        <ExamSection courseId={cursoId} />
      </Suspense>
      <NeedsMaterial section="plan" courseId={cursoId}>
        <PlanView courseId={cursoId} />
      </NeedsMaterial>
      <Suspense fallback={null}>
        <WeekPlan courseId={cursoId} />
      </Suspense>
    </div>
  );
}

export default function Page({ params }: PageProps<"/estudio/[cursoId]/plan">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-5">
      <h2 id="t" className="text-2xl font-bold">Plan de estudio</h2>
      <Suspense fallback={<ListSkeleton label="Cargando el plan…" />}>
        <Plan params={params} />
      </Suspense>
    </section>
  );
}
