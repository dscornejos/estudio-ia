"use client";

import { useCallback, useEffect, useState } from "react";
import { apiJson, type ApiPractice } from "@/lib/generation/client";

/** Temas, errores y examen pasado del curso. Es una ayuda: si no carga, se practica igual sin ella. */
export function usePractice(cursoId: string) {
  const [practice, setPractice] = useState<ApiPractice | null>(null);
  const reload = useCallback(
    () => apiJson<ApiPractice>(`/api/courses/${cursoId}/practice`).then(setPractice).catch(() => undefined),
    [cursoId],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { practice, reload };
}
