import type { PDFDocumentProxy } from "pdfjs-dist";

const CHUNK = 256 * 1024;

/**
 * Abre un PDF en el navegador (solo cliente). Build legacy por los Safari antiguos; sin WebAssembly ni eval,
 * que la CSP no permite. Los archivos de /pdfjs/ los copia scripts/pdf-assets.mjs.
 * Quien lo abre debe cerrarlo con doc.loadingTask.destroy().
 *
 * Con bytes (tamaño del archivo) se piden solo los trozos de las páginas que se miran: el almacenamiento no
 * expone Accept-Ranges a otros orígenes y pdf.js, por su cuenta, bajaría el libro entero. onLost avisa si un
 * trozo no llega (enlace caducado, sin conexión): el documento deja de servir y hay que abrirlo otra vez.
 */
export async function openPdf(url: string, opts: { bytes?: number; onLost?: () => void } = {}): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const base = `${window.location.origin}/pdfjs`;
  const part = async (begin: number, end: number) => {
    const r = await fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` } });
    if (r.status !== 206) {
      void r.body?.cancel();
      throw new Error("sin rangos");
    }
    return new Uint8Array(await r.arrayBuffer());
  };
  let range: InstanceType<typeof pdfjs.PDFDataRangeTransport> | undefined;
  if (opts.bytes && opts.bytes > CHUNK) {
    const first = await part(0, CHUNK).catch(() => null);
    if (first) {
      range = new pdfjs.PDFDataRangeTransport(opts.bytes, first);
      const transport = range;
      transport.requestDataRange = (begin: number, end: number) => {
        part(begin, end).then((d) => transport.onDataRange(begin, d), () => opts.onLost?.());
      };
    }
  }
  const params = {
    ...(range ? { range, rangeChunkSize: CHUNK } : { url }),
    isEvalSupported: false,
    enableScripting: false,
    useWasm: false,
    wasmUrl: `${base}/wasm/`,
    standardFontDataUrl: `${base}/standard_fonts/`,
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
