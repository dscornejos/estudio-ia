import type { Domain } from "@/lib/study/core/methodology";

/** Nombres de los dominios del núcleo para la interfaz. Sin "server-only": lo usan componentes cliente. */
export const DOMAIN_LABELS: Record<Domain, string> = {
  medicina_salud: "Medicina y ciencias de la salud",
  matematica: "Matemática",
  ciencias_exactas: "Física, química e ingeniería",
  programacion: "Programación",
  idiomas: "Idiomas",
  derecho_humanidades: "Derecho, humanidades y ciencias sociales",
  economia_negocios: "Economía, contabilidad y negocios",
  general: "General",
};

export function domainLabel(d: string | null | undefined): string {
  return (d && DOMAIN_LABELS[d as Domain]) || "Sin definir";
}
