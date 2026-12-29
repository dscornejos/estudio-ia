"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MathText } from "@/components/math-text";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { btnDanger, btnPrimary, btnSecondary, EmptyState, linkBtn, ListSkeleton } from "@/components/study-ui";
import { card as surface, field, muted } from "@/components/styles";
import { apiJson, postJson, setHidden } from "@/lib/generation/client";
import { BULK, type CardList } from "@/lib/study/deck/schemas";
import { CardForm, type CardDraft, type Topic } from "./card-form";

type Card = CardList["cards"][number];
type Filters = { q: string; topic: string; tag: string; hidden: boolean };
const NONE: Filters = { q: "", topic: "", tag: "", hidden: false };

const query = (f: Filters, offset = 0) =>
  new URLSearchParams({ q: f.q.trim(), topic: f.topic, tag: f.tag, hidden: f.hidden ? "1" : "", offset: String(offset) }).toString();

const ORIGIN: Record<string, string> = { propio: "Tuya", importado: "Importada" };

/** Lista, busca y edita las flashcards de la materia; desde aquí se crean, importan y exportan. */
export function DeckManager({ courseId, topics }: { courseId: string; topics: Topic[] }) {
  const [filters, setFilters] = useState(NONE);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<CardList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<string[] | null>(null);
  const [tag, setTag] = useState("");
  const [target, setTarget] = useState("");
  const request = useRef(0);
  const topicName = new Map(topics.map((t) => [t.id, t.name]));
  const base = `/api/courses/${courseId}/cards`;

  const load = useCallback(async (f: Filters, offset = 0) => {
    const mine = ++request.current;
    setError(null);
    try {
      const r = await apiJson<CardList>(`/api/courses/${courseId}/cards?${query(f, offset)}`);
      // Una respuesta vieja no pisa a la de la búsqueda actual.
      if (mine !== request.current) return;
      setData((d) => (offset && d ? { ...r, total: r.total || d.total, cards: [...d.cards, ...r.cards.filter((c) => !d.cards.some((x) => x.id === c.id))] } : r));
    } catch (e) {
      if (mine === request.current) setError(e instanceof Error ? e.message : "No se pudo cargar.");
    }
  }, [courseId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y al cambiar de filtro
    void load(filters);
  }, [filters, load]);

  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => {
      setSelected(new Set());
      setFilters((f) => ({ ...f, q: search }));
    }, 300);
    return () => clearTimeout(t);
  }, [search, filters.q]);

  const apply = (patch: Partial<Filters>) => {
    setSelected(new Set());
    setEditing(null);
    setFilters((f) => ({ ...f, ...patch }));
  };

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const message = await action();
      setSelected(new Set());
      await load(filters);
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  const bulk = (action: string, extra: object = {}) =>
    run(async () => {
      const r = await postJson<{ changed: number }>(`${base}/bulk`, { ids: [...selected], action, ...extra });
      return `${r.changed} ${r.changed === 1 ? "tarjeta actualizada" : "tarjetas actualizadas"}.`;
    });

  async function create(draft: CardDraft) {
    const r = await postJson<{ created: number }>(base, {
      origin: "propio",
      cards: [{ front: draft.front, back: draft.back, tags: draft.tags, ...(draft.topic_id ? { topic_id: draft.topic_id } : {}) }],
    });
    await load(filters);
    return r.created ? "Tarjeta guardada. Puedes escribir la siguiente." : "Ya tenías una tarjeta igual.";
  }

  async function save(id: string, draft: CardDraft) {
    await postJson(`/api/study-items/${id}`, draft, "PATCH");
    setEditing(null);
    await load(filters);
    setNotice("Cambios guardados.");
  }

  const cards = data?.cards ?? [];
  const filtered = filters.q !== "" || filters.topic !== "" || filters.tag !== "" || filters.hidden;
  const allSelected = cards.length > 0 && cards.slice(0, BULK).every((c) => selected.has(c.id));
  const exportQuery = query({ ...filters, hidden: false });

  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <p><Link href={`/estudio/${courseId}/flashcards`} className={linkBtn}>Volver al repaso</Link></p>
      <h2 id="t" className="text-2xl font-bold">Mis tarjetas</h2>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={btnPrimary} onClick={() => setCreating(true)} disabled={creating}>Nueva tarjeta</button>
        <Link href={`/estudio/${courseId}/flashcards/importar`} className={btnSecondary}>Importar de Anki o CSV</Link>
      </div>
      {creating && (
        <CardForm title="Nueva tarjeta" saveLabel="Guardar" topics={topics} onClose={() => setCreating(false)} onSave={create}
          initial={{ front: "", back: "", topic_id: topicName.has(filters.topic) ? filters.topic : null, tags: filters.tag ? [filters.tag] : [] }} />
      )}

      <div role="search" className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Buscar
          <input type="search" className={`${field} text-base font-normal`} value={search} maxLength={200} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Tema
          <select className={`${field} text-base font-normal`} value={filters.topic} onChange={(e) => apply({ topic: e.target.value })}>
            <option value="">Todos</option>
            <option value="ninguno">Sin tema</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Etiqueta
          <select className={`${field} text-base font-normal`} value={filters.tag} onChange={(e) => apply({ tag: e.target.value })}>
            <option value="">Todas</option>
            {filters.tag && !data?.tags.some((t) => t.tag === filters.tag) && <option value={filters.tag}>{filters.tag}</option>}
            {data?.tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} ({t.cards})</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5" checked={filters.hidden} onChange={(e) => apply({ hidden: e.target.checked })} />
          Ver las ocultas
        </label>
        {!filters.hidden && cards.length > 0 && (
          <p>
            Descargar {filtered ? "estas" : "todas"}:{" "}
            <a className={linkBtn} href={`${base}/export?format=anki&${exportQuery}`} download>para Anki</a>
            {" · "}
            <a className={linkBtn} href={`${base}/export?format=csv&${exportQuery}`} download>en CSV</a>
          </p>
        )}
      </div>

      <p role="status" className={`text-sm empty:hidden ${muted}`}>{notice}</p>
      <p role="alert" className="text-sm text-red-700 empty:hidden dark:text-red-400">{error}</p>

      {!data ? (
        error ? <button type="button" className={`${btnSecondary} self-start`} onClick={() => void load(filters)}>Reintentar</button> : <ListSkeleton label="Cargando tarjetas…" />
      ) : cards.length === 0 ? (
        filtered ? (
          <EmptyState title="Nada con esos filtros" action={<button type="button" className={btnSecondary} onClick={() => { setSearch(""); apply(NONE); }}>Quitar filtros</button>} />
        ) : (
          <EmptyState title="Aún no tienes tarjetas">Escribe la primera, importa un mazo o genera tarjetas desde tu material.</EmptyState>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-5" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(cards.slice(0, BULK).map((c) => c.id)))} />
              Seleccionar las que se ven
            </label>
            <p className={`text-sm ${muted}`}>{data.total} {data.total === 1 ? "tarjeta" : "tarjetas"}</p>
          </div>
          {selected.size > 0 && (
            <div role="group" aria-label="Acciones para las seleccionadas" className={`${surface} flex flex-col gap-3 p-3`}>
              <p className="font-semibold">{selected.size} {selected.size === 1 ? "seleccionada" : "seleccionadas"}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btnSecondary} disabled={busy} onClick={() => void bulk(filters.hidden ? "mostrar" : "ocultar")}>{filters.hidden ? "Mostrar" : "Ocultar"}</button>
                <button type="button" className={btnDanger} disabled={busy} onClick={() => setToDelete([...selected])}>Borrar</button>
              </div>
              <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) void bulk("etiquetar", { tag: tag.trim() }); }}>
                <input aria-label="Etiqueta" placeholder="Etiqueta" className={`${field} w-48!`} maxLength={40} value={tag} onChange={(e) => setTag(e.target.value)} />
                <button type="submit" className={btnSecondary} disabled={busy || !tag.trim()}>Etiquetar</button>
                <button type="button" className={btnSecondary} disabled={busy || !tag.trim()} onClick={() => void bulk("quitar_etiqueta", { tag: tag.trim() })}>Quitar etiqueta</button>
              </form>
              {topics.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Mover al tema" className={`${field} w-auto! max-w-full`} value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Sin tema</option>
                    {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <button type="button" className={btnSecondary} disabled={busy} onClick={() => void bulk("mover", { topic_id: target || null })}>Mover al tema</button>
                </div>
              )}
            </div>
          )}
          <ul className="flex flex-col gap-3">
            {cards.map((c: Card) => (
              <li key={c.id}>
                {editing === c.id ? (
                  <CardForm title="Editar tarjeta" saveLabel="Guardar cambios" topics={topics} initial={c} onClose={() => setEditing(null)} onSave={(d) => save(c.id, d)} />
                ) : (
                  <article className={`${surface} flex gap-3 p-3 sm:p-4`}>
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar: ${c.front.slice(0, 80)}`}
                      className="mt-1 size-5 shrink-0"
                      checked={selected.has(c.id)}
                      onChange={() => setSelected((s) => { const n = new Set(s); if (!n.delete(c.id) && n.size < BULK) n.add(c.id); return n; })}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-3 whitespace-pre-line break-words font-serif text-lg"><MathText text={c.front} /></p>
                      <p className={`mt-1 line-clamp-3 whitespace-pre-line break-words font-serif ${muted}`}><MathText text={c.back} /></p>
                      <p className={`mt-2 break-words text-sm ${muted}`}>
                        {[
                          ORIGIN[c.origin] ?? (c.format === "subrayado" ? "De un subrayado" : "Del material"),
                          c.edited ? "editada" : "",
                          c.topic_id ? (topicName.get(c.topic_id) ?? "") : "",
                          c.tags.join(", "),
                        ].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-5 text-sm">
                        <button type="button" className={`${linkBtn} min-h-11`} onClick={() => setEditing(c.id)}>Editar</button>
                        <button type="button" className={`${linkBtn} min-h-11`} disabled={busy} onClick={() => void run(async () => { await setHidden(c.id, !filters.hidden); return filters.hidden ? "Tarjeta recuperada." : "Tarjeta oculta: no saldrá en los repasos."; })}>
                          {filters.hidden ? "Mostrar" : "Ocultar"}
                        </button>
                        <button type="button" className={`${linkBtn} min-h-11`} onClick={() => setToDelete([c.id])}>Borrar</button>
                      </div>
                    </div>
                  </article>
                )}
              </li>
            ))}
          </ul>
          {cards.length < data.total && (
            <button type="button" className={`${btnSecondary} self-center`} onClick={() => void load(filters, cards.length)}>Ver más</button>
          )}
        </>
      )}
      <ConfirmDialog
        open={toDelete !== null}
        title={toDelete?.length === 1 ? "Borrar tarjeta" : "Borrar tarjetas"}
        confirmLabel="Borrar"
        busy={busy}
        onCancel={() => setToDelete(null)}
        onConfirm={() => void run(async () => {
          const r = await postJson<{ changed: number }>(`${base}/bulk`, { ids: toDelete, action: "borrar" });
          return `${r.changed} ${r.changed === 1 ? "tarjeta borrada" : "tarjetas borradas"}.`;
        })}
      >
        {toDelete?.length === 1 ? "Se borra la tarjeta" : `Se borran ${toDelete?.length} tarjetas`} con su historial de repasos. No se puede deshacer.
      </ConfirmDialog>
    </section>
  );
}
