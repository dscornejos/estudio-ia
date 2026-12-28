"use client";

import { btnPrimary, EmptyState } from "@/components/study-ui";

/** Fallo dentro de una pestaña del curso: se conservan el título y las demás pestañas. */
export default function CourseError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert">
      <EmptyState title="No pudimos cargar esta parte" action={<button type="button" onClick={() => retry()} className={btnPrimary}>Reintentar</button>}>
        Tu material y tu progreso están a salvo. Si sigue fallando, prueba otra pestaña o vuelve en unos minutos.
      </EmptyState>
    </div>
  );
}
