import type { Domain } from "@/lib/study/core/methodology";

/** Color del forro del cuaderno según el tipo de materia: el mismo en la lista de cursos y dentro del curso. */
const COVERS: Record<Domain, string> = {
  medicina_salud: "#b8405a",
  matematica: "#2f62b5",
  ciencias_exactas: "#0f7480",
  programacion: "#45566b",
  idiomas: "#d08a1d",
  derecho_humanidades: "#75508f",
  economia_negocios: "#a35a2a",
  general: "#3b7d50",
};

export function coverColor(domain: string | null | undefined): string {
  return COVERS[domain as Domain] ?? COVERS.general;
}
