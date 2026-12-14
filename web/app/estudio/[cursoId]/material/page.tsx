import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/components/study-ui";
import { repo } from "@/lib/study/mock-data";
import type { Material, MaterialKind, MaterialStatus } from "@/lib/study/types";

export const metadata: Metadata = { title: "Material · Estudio IA" };

const KIND: Record<MaterialKind, string> = { notas: "Notas", libro: "Libro", silabo: "Sílabo", examen: "Examen pasado" };

// Cada estado dice qué pasó y qué hacer.
const STATUS: Record<MaterialStatus, { label: string; help?: string; error?: boolean }> = {
  listo: { label: "Listo" },
  procesando: { label: "Procesando…", help: "Te avisamos aquí cuando termine." },
  sin_texto: { label: "Sin texto", error: true, help: "Parece un escaneo sin texto. Sube una versión con texto seleccionable." },
  cifrado: { label: "Protegido con clave", error: true, help: "Quita la contraseña del PDF y vuelve a subirlo." },
  muy_grande: { label: "Muy grande", error: true, help: "Supera 100 MB. Divídelo en partes y súbelas por separado." },
};

function Row({ m }: { m: Material }) {
  const s = STATUS[m.status];
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{m.name}</span>
        <span className={s.error ? "font-medium text-red-800 dark:text-red-300" : "text-sm text-zinc-700 dark:text-zinc-300"}>
          {s.error ? "Error: " : ""}{s.label}
        </span>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {KIND[m.kind]}{m.pages ? ` · ${m.pages} páginas` : ""}
      </p>
      {s.help && <p className="text-sm">{s.help}</p>}
    </li>
  );
}

async function List({ params }: { params: Promise<{ cursoId: string }> }) {
  const { cursoId } = await params;
  const items = await repo.listMaterials(cursoId);
  if (items.length === 0) {
    return <EmptyState title="Aún no hay material">Sube tus notas, libro, sílabo o un examen pasado.</EmptyState>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((m) => <Row key={m.id} m={m} />)}
    </ul>
  );
}

export default function Page(props: PageProps<"/estudio/[cursoId]/material">) {
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <h2 id="t" className="text-lg font-semibold">Biblioteca de material</h2>
      <Suspense fallback={<p role="status">Cargando material…</p>}>
        <List params={props.params} />
      </Suspense>
    </section>
  );
}
