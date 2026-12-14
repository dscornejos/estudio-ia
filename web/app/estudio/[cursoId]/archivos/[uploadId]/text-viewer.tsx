"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { api, ApiError, type Upload } from "@/components/material/api";

type Page = { page: number; content: string; source: string };
type Data = { pages: Page[]; total_pages: number };
const linkBtn = "underline focus:outline-2 focus:outline-offset-2 focus:outline-blue-600";
const navBtn = "rounded-md border border-zinc-400 px-4 py-2 font-medium focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 disabled:opacity-50";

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
        <a href={`/estudio/${courseId}/material`} className={`${linkBtn} text-sm`}>← Volver al material</a>
        <h1 className="mt-2 break-all text-2xl font-semibold tracking-tight">{upload?.file_name ?? "Texto extraído"}</h1>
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
            <button type="button" className={navBtn} disabled={page <= 1 || loading} onClick={() => go(page - 1)}>Anterior</button>
            <p role="status" aria-live="polite" className="py-2">Página {page} de {total}</p>
            <button type="button" className={navBtn} disabled={page >= total || loading} onClick={() => go(page + 1)}>Siguiente</button>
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
                  className="w-24 rounded-md border border-zinc-400 bg-transparent px-3 py-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 aria-[invalid=true]:border-red-700"
                />
              </div>
              <button type="submit" className={navBtn}>Ir</button>
            </form>
          </nav>
          <p id="goto-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{gotoError}</p>
          <article aria-busy={loading} className="flex flex-col gap-2">
            {current?.source === "ocr" && <p className="text-sm text-amber-800 dark:text-amber-300">Esta página viene de reconocimiento de texto (OCR); puede tener errores.</p>}
            {current && current.content.trim() ? (
              <div className="whitespace-pre-wrap rounded-md border border-zinc-300 p-4 leading-relaxed dark:border-zinc-700">{current.content}</div>
            ) : (
              <p className="rounded-md border border-dashed border-zinc-400 p-6 text-center">Esta página no tiene texto.</p>
            )}
          </article>
        </>
      )}
    </>
  );
}
