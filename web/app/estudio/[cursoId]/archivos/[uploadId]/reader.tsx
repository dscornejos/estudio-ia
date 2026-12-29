"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/form";
import { api, ApiError } from "@/components/material/api";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/styles";
import { Icon } from "@/components/icons";
import { ListSkeleton } from "@/components/study-ui";
import { useReadingChrome } from "@/components/use-focus-chrome";
import { anchor, covers, locateQuote, readable, snap, toCodePoints, type Span } from "@/lib/reader/anchor";
import { readHash } from "@/lib/reader/link";
import { HIGHLIGHT_KINDS, KIND_LABEL, MAX_HIGHLIGHT, type Highlight, type HighlightKind } from "@/lib/reader/types";
import { HighlightPanel, SWATCH } from "./highlight-panel";
import { domOffset, PageText, type Placed } from "./page-text";

const PdfPage = dynamic(() => import("@/components/material/pdf-page").then((m) => m.PdfPage), { ssr: false, loading: () => <p role="status">Abriendo la página original…</p> });

type TextPage = { page: number; content: string; source: string };
const byPlace = (a: Highlight, b: Highlight) => a.page - b.page || a.start_at - b.start_at;
const seg = "flex min-h-10 cursor-pointer items-center justify-center rounded-[0.625rem] px-3 text-center font-semibold transition-colors has-[:checked]:bg-surface has-[:checked]:text-blue-700 has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-500 dark:has-[:checked]:bg-blue-400 dark:has-[:checked]:text-zinc-950";

const turn = "flex items-center justify-center rounded-lg font-semibold tabular-nums disabled:opacity-35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500";

export function Reader({
  courseId,
  uploadId,
  firstPage,
  resumed,
  total,
  bytes,
  isPdf,
  initial,
  listFailed,
}: {
  courseId: string;
  uploadId: string;
  firstPage: number;
  resumed: boolean;
  total: number;
  bytes: number;
  isPdf: boolean;
  initial: Highlight[];
  listFailed: boolean;
}) {
  const [page, setPage] = useState(firstPage);
  const [data, setData] = useState<TextPage | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"texto" | "original">("texto");
  const [goto, setGoto] = useState("");
  const [gotoError, setGotoError] = useState("");

  const [highlights, setHighlights] = useState(initial);
  const [draft, setDraft] = useState<Span | null>(null);
  const [tapping, setTapping] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** A qué se vino: la cita o el subrayado del enlace, con su página. */
  const [target, setTarget] = useState<{ page: number; cita: string | null; sub: string | null } | null>(null);
  const [unsaved, setUnsaved] = useState<{ id: string; note: string } | null>(null);
  const [openedPdf, setOpenedPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useReadingChrome();
  const gotoRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  /** Un dedo sobre la barra puede deshacer la selección antes del clic: mientras tanto se ignora el cambio. */
  const holding = useRef(false);
  /** Sube con cada cambio propio: una lista pedida antes no debe pisarlo. */
  const changes = useRef(0);

  const text = data?.page === page ? data.content : null;
  const empty = text !== null && !text.trim();
  // Sin texto (escaneada), la página original es lo único que se puede leer.
  const original = isPdf && (view === "original" || empty);

  useEffect(() => {
    let live = true;
    api<{ pages: TextPage[] }>(`/api/uploads/${uploadId}/text?page=${page}`)
      .then((r) => {
        if (!live) return;
        setData(r.pages[0] ?? { page, content: "", source: "text" });
        setLoadError("");
      })
      .catch((e: unknown) => live && setLoadError(e instanceof ApiError ? e.message : "No pudimos cargar el texto."));
    return () => {
      live = false;
    };
  }, [uploadId, page, attempt]);

  // Guarda dónde se quedó cuando lleva un momento en la página; si falla, no molesta.
  useEffect(() => {
    const t = setTimeout(() => {
      void api(`/api/uploads/${uploadId}/position`, { method: "PUT", body: JSON.stringify({ page }) }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [uploadId, page]);

  // Next conserva esta pantalla oculta y la vuelve a mostrar tal cual quedó: al aparecer (los efectos se
  // repiten) manda el enlace, que puede traer otra página, una cita o un subrayado.
  useEffect(() => {
    const read = () => {
      const p = Number(new URLSearchParams(window.location.search).get("page"));
      const valid = Number.isInteger(p) && p >= 1 && p <= total;
      const h = readHash(window.location.hash);
      if (valid) setPage(p);
      if (h.cita || h.sub) {
        setTarget({ page: valid ? p : firstPage, ...h });
        setActiveId(h.sub);
        setView("texto");
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [total, firstPage]);

  useEffect(() => {
    let live = true;
    const before = changes.current;
    api<{ highlights: Highlight[] }>(`/api/uploads/${uploadId}/highlights`)
      .then((r) => live && changes.current === before && setHighlights(r.highlights))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [uploadId]);

  const change = useCallback((f: (hs: Highlight[]) => Highlight[]) => {
    changes.current++;
    setHighlights(f);
  }, []);

  /** Guarda la nota de un panel que ya se cerró; si falla, se ofrece reintentar sin perder el texto. */
  const saveLater = useCallback(
    async (id: string, note: string) => {
      setUnsaved(null);
      try {
        const r = await api<{ highlight: Highlight }>(`/api/highlights/${id}`, { method: "PATCH", body: JSON.stringify({ note }), keepalive: true });
        change((hs) => hs.map((x) => (x.id === id ? r.highlight : x)));
      } catch {
        setUnsaved({ id, note });
      }
    },
    [change],
  );

  const onPage = useMemo(() => highlights.filter((h) => h.page === page), [highlights, page]);
  const placed = useMemo<Placed[]>(
    () => (text === null ? [] : onPage.flatMap((h) => {
      const s = anchor(text, h);
      return s ? [{ ...s, h }] : [];
    })),
    [onPage, text],
  );
  const cita = target?.page === page ? target.cita : null;
  const citaSpan = useMemo(() => (cita && text ? locateQuote(text, cita) : null), [cita, text]);
  const active = onPage.find((h) => h.id === activeId) ?? null;

  // Al llegar desde una cita o un subrayado se baja hasta él, una sola vez.
  const jumped = useRef<typeof target>(null);
  useEffect(() => {
    if (!target || jumped.current === target || target.page !== page || text === null) return;
    const el = textRef.current?.querySelector(target.sub ? `[data-sub="${CSS.escape(target.sub)}"]` : "[data-cita]");
    if (!el) return;
    jumped.current = target;
    el.scrollIntoView({ block: "center" });
  }, [target, page, text, citaSpan, placed]);

  // Selección con el ratón o el dedo.
  useEffect(() => {
    if (tapping || original) return;
    const read = () => {
      if (holding.current) return;
      const sel = window.getSelection();
      const root = textRef.current;
      if (!root || text === null || !sel || sel.rangeCount === 0 || sel.isCollapsed) return setDraft(null);
      const r = sel.getRangeAt(0);
      if (!r.intersectsNode(root)) return setDraft(null);
      setError("");
      // Lo que se sale del texto se recorta a sus bordes.
      setDraft(snap(text, { start: domOffset(root, r.startContainer, r.startOffset) ?? 0, end: domOffset(root, r.endContainer, r.endOffset) ?? text.length }));
    };
    // En window: el dedo puede soltarse fuera de la barra. Al soltar se vuelve a leer lo que quede elegido.
    const release = () => {
      if (!holding.current) return;
      setTimeout(() => {
        holding.current = false;
        read();
      }, 400);
    };
    document.addEventListener("selectionchange", read);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      holding.current = false;
      document.removeEventListener("selectionchange", read);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [tapping, original, text]);

  const go = useCallback((p: number) => {
    setPage(p);
    setDraft(null);
    setActiveId(null);
    setError("");
    window.getSelection()?.removeAllRanges();
    window.history.replaceState(null, "", `?page=${p}`);
    topRef.current?.scrollIntoView({ block: "start" });
  }, []);

  function onGoto(e: FormEvent) {
    e.preventDefault();
    const n = Number(goto);
    if (!Number.isInteger(n) || n < 1 || n > total) return setGotoError(`Escribe un número de página entre 1 y ${total}.`);
    setGotoError("");
    setGoto("");
    go(n);
  }

  /** Tocar una oración la elige; otra más alarga hasta ella; la misma, sola, la suelta. */
  function onTap(s: Span) {
    setError("");
    const hit = placed.find((p) => p.start < s.end && p.end > s.start);
    if (!draft && hit) return setActiveId(hit.h.id);
    setActiveId(null);
    if (!draft) return setDraft(snap(text!, s));
    if (covers(s, draft)) return setDraft(null);
    // Dentro de lo elegido, se queda solo con la tocada; fuera, alarga hasta ella.
    const inside = s.start < draft.end && s.end > draft.start;
    setDraft(snap(text!, inside ? s : { start: Math.min(draft.start, s.start), end: Math.max(draft.end, s.end) }));
  }

  function clearDraft() {
    setDraft(null);
    window.getSelection()?.removeAllRanges();
  }

  async function mark(kind: HighlightKind) {
    if (!draft || text === null || saving) return;
    const start = toCodePoints(text, draft.start);
    const end = toCodePoints(text, draft.end);
    if (end - start > MAX_HIGHLIGHT) return setError("Es demasiado largo para un subrayado. Elige un fragmento más corto.");
    setSaving(true);
    setError("");
    try {
      const { highlight: h } = await api<{ highlight: Highlight }>(`/api/uploads/${uploadId}/highlights`, { method: "POST", body: JSON.stringify({ page, start, end, kind }) });
      change((hs) => [...hs.filter((x) => x.id !== h.id), h].sort(byPlace));
      clearDraft();
      setActiveId(h.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subrayar.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, section[aria-label='Subrayado']")) return;
      if (draft) {
        // Con teclado la barra queda lejos en el orden de foco: 1, 2 y 3 subrayan desde el texto.
        const kind = HIGHLIGHT_KINDS[Number(e.key) - 1];
        if (kind) return void mark(kind);
        if (e.key === "Escape") return clearDraft();
      }
      if (e.key === "ArrowRight" && page < total) go(page + 1);
      if (e.key === "ArrowLeft" && page > 1) go(page - 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // El panel tapa la parte baja de la pantalla: el subrayado abierto se sube para que quede a la vista.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = activeId && textRef.current?.querySelector(`[data-sub="${CSS.escape(activeId)}"]`);
    if (!el || !panelRef.current) return;
    const hidden = el.getBoundingClientRect().bottom + 16 - panelRef.current.getBoundingClientRect().top;
    if (hidden > 0) window.scrollBy({ top: Math.min(hidden, el.getBoundingClientRect().top - 16) });
  }, [activeId]);

  function close() {
    const id = activeId;
    setActiveId(null);
    textRef.current?.querySelector<HTMLElement>(`[data-sub="${id}"][tabindex]`)?.focus({ preventScroll: true });
  }

  const pager = (
    <div className="flex items-center gap-3">
      <button type="button" className={btnSecondary} disabled={page <= 1} onClick={() => go(page - 1)}>Anterior</button>
      <button type="button" className={btnSecondary} disabled={page >= total} onClick={() => go(page + 1)}>Siguiente</button>
    </div>
  );

  return (
    <>
      <div ref={topRef} className="hidden scroll-mt-4 flex-wrap items-center gap-x-4 gap-y-3 lg:flex">
        {pager}
        <p>Página {page} de {total}</p>
      </div>
      <p role="status" className="sr-only">Página {page} de {total}</p>
      {resumed && page === firstPage && <p className={`text-[0.95rem] ${muted}`}>Sigues donde te quedaste. <button type="button" className={linkBtn} onClick={() => go(1)}>Ir al principio</button></p>}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 sm:gap-x-5">
        {isPdf && !empty && (
          <fieldset>
            <legend className="sr-only">Cómo ver la página</legend>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-200 p-1 dark:bg-zinc-800">
              {(["texto", "original"] as const).map((v) => (
                <label key={v} className={seg}>
                  <input type="radio" name="vista" className="sr-only" checked={view === v} onChange={() => { setView(v); clearDraft(); }} />
                  {v === "texto" ? "Texto" : "Original"}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!original && !empty && (
          <button type="button" aria-pressed={tapping} onClick={() => { clearDraft(); setTapping(!tapping); }} className={`${btnSecondary} px-3.5! aria-pressed:border-blue-700 aria-pressed:text-blue-700 aria-pressed:ring-1 aria-pressed:ring-blue-700 dark:aria-pressed:border-blue-300 dark:aria-pressed:text-blue-300 dark:aria-pressed:ring-blue-300`}>
            <Icon name="subrayados" size={20} />Tocar frases
          </button>
        )}
        {original && !empty && <p className={`text-[0.95rem] ${muted}`}>Para subrayar, vuelve a Texto.</p>}
      </div>

      {unsaved && (
        <div className="flex flex-col items-start gap-2">
          <Notice>No se guardó tu nota: «{unsaved.note}»</Notice>
          <button type="button" className={linkBtn} onClick={() => void saveLater(unsaved.id, unsaved.note)}>Guardarla ahora</button>
        </div>
      )}
      {listFailed && <Notice>No pudimos cargar tus subrayados. Recarga la página para verlos.</Notice>}
      {cita && text !== null && !citaSpan && !original && (
        <p className={`text-[0.95rem] ${muted}`}>No encontramos la frase exacta en esta página: <q className="font-serif italic">{cita}</q></p>
      )}

      <p role="status" className="sr-only">{draft ? "Fragmento elegido. Pulsa 1 para importante, 2 para memorizar, 3 si no lo entiendes o Escape para cancelar." : ""}</p>

      {loadError && text === null ? (
        <div className="flex flex-col items-start gap-2">
          <Notice>{loadError}</Notice>
          <button type="button" className={linkBtn} onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
        </div>
      ) : text === null ? (
        <ListSkeleton label="Cargando el texto…" />
      ) : original ? (
        empty && <p className={muted}>Todavía no hay texto de esta página, así que ves la original y no se puede subrayar. En Material verás si falta leerla.</p>
      ) : empty ? (
        <p className={`${card} p-8 text-center ${muted}`}>Esta página no tiene texto.</p>
      ) : (
        <article aria-label={`Texto de la página ${page}`} className={`${card} px-5 py-6 sm:px-9 sm:py-9`}>
          {data?.source === "ocr" && <p className="mb-4 text-sm text-amber-800 dark:text-amber-300">Este texto se leyó de una imagen y puede tener errores.{isPdf && " Compáralo en Original."}</p>}
          <PageText
            ref={textRef}
            text={text}
            reflow={isPdf}
            placed={placed}
            cita={citaSpan}
            picked={tapping ? draft : null}
            tapping={tapping}
            activeId={activeId}
            onOpen={(h) => setActiveId(h.id)}
            onTap={onTap}
          />
        </article>
      )}

      {/* Se deja montado al volver a Texto: cerrarlo obligaría a descargar otra vez el PDF. */}
      {(original || openedPdf) && <div hidden={!original}><PdfPage uploadId={uploadId} bytes={bytes} page={page} visible={original} onOpen={() => setOpenedPdf(true)} /></div>}

      {text !== null && !original && !empty && onPage.length === 0 && !draft && (
        <p className={muted}>{tapping ? "Toca una frase para subrayarla; toca otra para alargar el subrayado." : "Selecciona un fragmento para subrayarlo, anotarlo, hacer una flashcard o preguntar al tutor."}</p>
      )}

      {onPage.length > 0 && (
        <section aria-labelledby="en-pagina" className="flex flex-col gap-3">
          <h3 id="en-pagina" className="text-lg font-bold">Subrayados de esta página</h3>
          <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
            {onPage.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => setActiveId(h.id)} className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 sm:px-5 dark:hover:bg-zinc-800/50">
                  <span className="line-clamp-2 font-serif"><span className={SWATCH[h.kind]}>{readable(h.quote)}</span></span>
                  <span className="sr-only">{KIND_LABEL[h.kind]}.</span>
                  {h.note && <span className="text-[0.95rem] whitespace-pre-line">{h.note}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="hidden lg:block">{pager}</div>
        <form onSubmit={onGoto} noValidate className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <label htmlFor="goto">Ir a la página</label>
          <input ref={gotoRef} id="goto" inputMode="numeric" value={goto} onChange={(e) => setGoto(e.target.value)} aria-invalid={gotoError ? true : undefined} aria-describedby="goto-error" className={`${field} w-18!`} />
          <button type="submit" className={btnSecondary}>Ir</button>
        </form>
      </div>
      <p id="goto-error" role="alert" className="text-sm text-red-800 empty:hidden dark:text-red-300">{gotoError}</p>

      <nav aria-label="Páginas" className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-300 bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] lg:hidden dark:border-zinc-700">
        <div className="mx-auto grid h-14 max-w-lg grid-cols-[3.5rem_1fr_3.5rem] items-stretch px-1">
          <button type="button" aria-label="Página anterior" className={turn} disabled={page <= 1} onClick={() => go(page - 1)}><Icon name="atras" size={26} /></button>
          <button type="button" className={turn} aria-label={`Página ${page} de ${total}. Ir a otra página`} onClick={() => gotoRef.current?.focus()}>Página {page} de {total}</button>
          <button type="button" aria-label="Página siguiente" className={`${turn} [&_svg]:rotate-180`} disabled={page >= total} onClick={() => go(page + 1)}><Icon name="atras" size={26} /></button>
        </div>
      </nav>

      {(draft || active) && (
        <div ref={panelRef} className="sticky bottom-(--barra) z-20 -mx-4 max-h-[60svh] overflow-y-auto border-t border-zinc-300 bg-background px-4 py-3 shadow-[0_-10px_24px_-14px_rgb(10_31_45/0.35)] sm:mx-0 sm:rounded-t-xl sm:border sm:px-5 dark:border-zinc-600">
          {draft ? (
            <div
              role="group"
              aria-label="Subrayar el fragmento elegido"
              // Sin esto, pulsar un botón quitaría la selección del texto.
              onPointerDown={() => { holding.current = !tapping; }}
              onMouseDown={(e) => e.preventDefault()}
              className="grid grid-cols-[auto_auto_auto] items-center gap-2 sm:flex sm:flex-wrap"
            >
              <div className="col-span-3 flex items-center justify-between sm:mr-2"><p className="font-semibold">Subrayar como</p><button type="button" className={`${linkBtn} px-1 py-2 sm:hidden`} onClick={clearDraft}>Cancelar</button></div>
              {HIGHLIGHT_KINDS.map((k) => (
                <button key={k} type="button" disabled={saving} className={`${btnSecondary} px-1! text-[0.9rem] whitespace-nowrap sm:px-3! sm:text-base`} onClick={() => void mark(k)}><span className={SWATCH[k]}>{KIND_LABEL[k]}</span></button>
              ))}
              <button type="button" className={`${linkBtn} px-2 py-2 max-sm:hidden`} onClick={clearDraft}>Cancelar</button>
              {error && <p role="alert" className="col-span-3 basis-full text-sm text-red-800 dark:text-red-300">{error}</p>}
            </div>
          ) : (
            active && (
              <HighlightPanel
                key={active.id}
                courseId={courseId}
                highlight={active}
                onChange={(h) => change((hs) => hs.map((x) => (x.id === h.id ? h : x)))}
                onLeave={(id, note) => void saveLater(id, note)}
                onRemoved={(id) => {
                  change((hs) => hs.filter((x) => x.id !== id));
                  setActiveId(null);
                }}
                onClose={close}
              />
            )
          )}
        </div>
      )}
    </>
  );
}
