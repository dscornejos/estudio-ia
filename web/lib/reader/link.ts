/**
 * Enlace a una página del lector. La frase citada va en el fragmento (#), que el navegador no envía al
 * servidor: así el material no queda en registros de acceso.
 */
export function readerHref(courseId: string, uploadId: string, page: number, quote?: string | null): string {
  const hash = quote ? `#cita=${encodeURIComponent(quote)}` : "";
  return `/estudio/${courseId}/archivos/${uploadId}?page=${page}${hash}`;
}

export function highlightHref(courseId: string, uploadId: string, page: number, id: string): string {
  return `/estudio/${courseId}/archivos/${uploadId}?page=${page}#sub=${id}`;
}

export function readHash(hash: string): { cita: string | null; sub: string | null } {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { cita: p.get("cita"), sub: p.get("sub") };
}
