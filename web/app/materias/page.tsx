import type { Metadata } from "next";
import { Suspense } from "react";
import { CoursesClient } from "./courses-client";
import { requireSession } from "./session";

export const metadata: Metadata = { title: "Mis materias · Estudio IA" };

async function Courses() {
  await requireSession();
  return <CoursesClient />;
}

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Mis materias</h1>
      <Suspense fallback={<p>Cargando tus materias…</p>}>
        <Courses />
      </Suspense>
    </main>
  );
}
