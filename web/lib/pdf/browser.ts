import type { PDFDocumentProxy } from "pdfjs-dist";

/**
 * Abre un PDF en el navegador (solo cliente). Build legacy por los Safari antiguos; sin WebAssembly ni eval,
 * que la CSP no permite. Los archivos de /pdfjs/ los copia scripts/pdf-assets.mjs.
 * Quien lo abre debe cerrarlo con doc.loadingTask.destroy().
 */
export async function openPdf(url: string): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const base = `${window.location.origin}/pdfjs`;
  const params = {
    url,
    isEvalSupported: false,
    enableScripting: false,
    useWasm: false,
    wasmUrl: `${base}/wasm/`,
    standardFontDataUrl: `${base}/standard_fonts/`,
    // Un libro de 50 MB: se piden solo los trozos de las páginas que se miran.
    disableAutoFetch: true,
    disableStream: true,
    verbosity: 0,
  };
  return pdfjs.getDocument(params).promise as unknown as Promise<PDFDocumentProxy>;
}

/** URL firmada de 5 minutos de un archivo propio, la misma que usa «Descargar». */
export async function signedUrl(uploadId: string): Promise<string> {
  const res = await fetch(`/api/uploads/${uploadId}/download`, { credentials: "same-origin" });
  if (!res.ok) throw new Error("No pudimos abrir el archivo original.");
  return ((await res.json()) as { url: string }).url;
}
