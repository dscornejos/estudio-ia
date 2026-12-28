"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/styles";
import { api, ApiError, type Upload } from "@/components/material/api";

type Page = { page: number; content: string; source: string };
type Data = { pages: Page[]; total_pages: number };

export function TextViewer({ courseId, uploadId }: { courseId: string; uploadId: string }) {
  const [upload, setUpload] = useState<Upload | null>(null);
  const [page, setPage] = useState(() => {
    const p = typeof window === "undefined" ? 1 : Number(new URLSearchParams(window.location.search).get("page"));
    return Number.isInteger(p) && p >= 1 ? p : 1;
  });
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<{ msg: string; notReady: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [goto, setGoto] = useState("");
  const [gotoError, setGotoError] = useState<string | null>(null);

  useEffect(() => {
    api<{ upload: Upload }>(`/api/uploads/${uploadId}`).then((r) => setUpload(r.upload)).catch(() => undefined);
  }, [uploadId]);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    api<Data>(`/api/uploads/${uploadId}/text?page=${page}`)
      .then((r) => {
        if (cancelled) return;
        setData(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError({ msg: e instanceof Error ? e.message : "No pudimos cargar el texto.", notReady: e instanceof ApiError && e.status === 409 });
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [uploadId, page]);

  function go(p: number) {
    setPage(p);
    window.history.replaceState(null, "", `?page=${p}`);
  }
  function onGoto(e: FormEvent) {
    e.preventDefault();
    const n = Number(goto);
    const total = data?.total_pages ?? 1;
    if (!Number.isInteger(n) || n < 1 || n > total) {
      setGotoError(`Escribe un número de página entre 1 y ${total}.`);
      return;
    }
    setGotoError(null);
    go(n);
  }

  const total = data?.total_pages ?? 0;
  const current = data?.pages.find((p) => p.page === page) ?? data?.pages[0];
  return (
    <>
      <div>
        <a href={`/estudio/${courseId}/material`} className={linkBtn}>Volver al material</a>
        <h2 className="mt-3 font-serif text-2xl font-semibold [overflow-wrap:anywhere]">{upload?.file_name ?? "Texto extraído"}</h2>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-2">
          <Notice>{error.notReady ? "El texto todavía no está listo. Vuelve en unos momentos." : error.msg}</Notice>
          <button type="button" onClick={() => go(page)} className={linkBtn}>Reintentar</button>
        </div>
      ) : !data ? (
        <p role="status">Cargando el texto…</p>
      ) : (
        <>
          <nav aria-label="Paginación del texto" className="flex flex-wrap items-end gap-3">
            <button type="button" className={btnSecondary} disabled={page <= 1 || loading} onClick={() => go(page - 1)}>Anterior</button>
            <p role="status" aria-live="polite" className="py-2">Página {page} de {total}</p>
            <button type="button" className={btnSecondary} disabled={page >= total || loading} onClick={() => go(page + 1)}>Siguiente</button>
            <form onSubmit={onGoto} noValidate className="ml-auto flex items-end gap-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="goto" className="text-sm font-medium">Ir a la página</label>
                <input
                  id="goto"
                  inputMode="numeric"
                  value={goto}
                  onChange={(e) => setGoto(e.target.value)}
                  aria-invalid={gotoError ? true : undefined}
                  aria-describedby={gotoError ? "goto-error" : undefined}
                  className={`${field} w-24!`}
                />
              </div>
              <button type="submit" className={btnSecondary}>Ir</button>
            </form>
          </nav>
          <p id="goto-error" role="alert" className="empty:hidden text-sm text-red-700 dark:text-red-400">{gotoError}</p>
          <article aria-busy={loading} className="flex flex-col gap-2">
            {current?.source === "ocr" && <p className="text-sm text-amber-800 dark:text-amber-300">Esta página viene de reconocimiento de texto (OCR); puede tener errores.</p>}
            {current && current.content.trim() ? (
              <div className={`${card} px-5 py-6 font-serif text-lg leading-[1.75] whitespace-pre-wrap sm:px-9 sm:py-9`}>{current.content}</div>
            ) : (
              <p className={`${card} p-8 text-center ${muted}`}>Esta página no tiene texto.</p>
            )}
          </article>
        </>
      )}
    </>
  );
}
