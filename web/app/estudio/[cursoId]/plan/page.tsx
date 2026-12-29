import { ListSkeleton } from "@/components/study-ui";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireSession } from "@/lib/auth/page-session";
import { PlanView } from "./plan-view";
import { WeekPlan } from "./week-plan";

export const metadata: Metadata = { title: "Plan de estudio · Estudiora" };

async function Plan({ params }: { params: Promise<{ cursoId: string }> }) {
  await requireSession();
  const { cursoId } = await params;
  return (
    <div className="flex flex-col gap-10">
      <PlanView courseId={cursoId} />
      <Suspense fallback={null}>
        <WeekPlan courseId={cursoId} />
      </Suspense>
    </div>
  );
}

export default function Page({ params }: PageProps<"/estudio/[cursoId]/plan">) {
  return (
    <Suspense fallback={<ListSkeleton label="Cargando el plan…" />}>
      <Plan params={params} />
    </Suspense>
  );
}
