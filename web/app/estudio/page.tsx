import type { Metadata } from "next";
import { Suspense } from "react";
import { CoursesClient } from "@/components/material/courses-client";
import { PageShell } from "@/components/study-ui";
import { requireSession } from "@/lib/auth/page-session";

export const metadata: Metadata = { title: "Mis cursos · Estudio IA" };

async function Courses() {
  await requireSession();
  return <CoursesClient />;
}

export default function Page() {
  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Mis cursos</h1>
      <Suspense fallback={<p role="status">Cargando tus cursos…</p>}>
        <Courses />
      </Suspense>
    </PageShell>
  );
}
