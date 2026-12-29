"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/form";
import { card, linkBtn } from "@/components/styles";
import { openPdf, signedUrl } from "@/lib/pdf/browser";

/** Una página del PDF original, con sus figuras y fórmulas. */
export function PdfPage({ uploadId, bytes, page, visible, onOpen }: { uploadId: string; bytes: number; page: number; visible: boolean; onOpen: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** El enlace firmado dura 5 minutos: si caduca a mitad de lectura se abre otra vez, sin preguntar. */
  const openedAt = useRef(0);
  const retry = useCallback(() => {
    if (Date.now() - openedAt.current > 240_000) setAttempt((n) => n + 1);
    else setFailed(true);
  }, []);
  const opening = useRef(onOpen);
  useEffect(() => {
    opening.current = onOpen;
  });

  useEffect(() => {
    let live = true;
    let opened: PDFDocumentProxy | null = null;
    const lost = () => live && retry();
    signedUrl(uploadId)
      .then((url) => openPdf(url, { bytes, onLost: lost }))
      .then((d) => {
        if (!live) return void d.loadingTask.destroy();
        opened = d;
        openedAt.current = Date.now();
        setDoc(d);
        opening.current();
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      void opened?.loadingTask.destroy();
      setDoc(null);
    };
  }, [uploadId, bytes, attempt, retry]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!doc || !width || !visible) return;
    let live = true;
    let task: RenderTask | null = null;
    (async () => {
      const p = await doc.getPage(page);
      const el = canvas.current;
      if (!live || !el) return;
      const base = p.getViewport({ scale: 1 });
      // Tope de píxeles: los celulares descartan lienzos muy grandes y quedarían en blanco.
      const wanted = (width / base.width) * Math.min(2, window.devicePixelRatio || 1);
      const scale = Math.min(wanted, Math.sqrt(12_000_000 / (base.width * base.height)));
      const viewport = p.getViewport({ scale });
      // Se dibuja aparte y se copia entero: así no parpadea al cambiar de página.
      const draft = document.createElement("canvas");
      draft.width = Math.floor(viewport.width);
      draft.height = Math.floor(viewport.height);
      task = p.render({ canvas: draft, viewport });
      await task.promise;
      if (!live) return;
      el.width = draft.width;
      el.height = draft.height;
      el.getContext("2d")!.drawImage(draft, 0, 0);
      setShown(page);
    })().catch(() => live && retry());
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page, width, visible, retry]);

  return (
    <div ref={box} aria-busy={shown !== page}>
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <Notice>No pudimos mostrar la página original.</Notice>
          <button type="button" className={linkBtn} onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Reintentar</button>
        </div>
      ) : (
        <>
          {shown !== page && <p role="status" className="animate-shimmer pb-3">Abriendo la página original…</p>}
          <canvas ref={canvas} role="img" aria-label={`Página ${page} del archivo original`} className={`${card} block h-auto w-full bg-white ${shown === 0 ? "invisible h-0" : ""}`} />
        </>
      )}
    </div>
  );
}
