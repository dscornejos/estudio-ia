"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BoxStage } from "@/components/boards/box-stage";
import { btnPrimary, btnSecondary, card, field, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { apiJson } from "@/lib/generation/client";
import { openPdf, signedUrl } from "@/lib/pdf/browser";
import { MAX_REGIONS, type Diagram } from "@/lib/study/boards";
import { pictureFromBlob, pictureFromPdf, type Picture } from "@/lib/study/diagram-image";
import { cropPieces, findLabels, labelRegion, type Box } from "@/lib/study/occlusion";
import type { TechniqueTopic } from "@/lib/study/technique-material";

type Upload = { id: string; file_name: string; mime: string | null; status: string; pages: number | null; bytes: number };
type Origin = { name: string; uploadId: string | null; bytes?: number; doc: PDFDocumentProxy | null; page: number };
const usable = (u: Upload) => u.status === "listo" && /^(application\/pdf|image\/(png|jpeg))$/.test(u.mime ?? "");
/** Por trozos: de un libro solo baja lo que se mira. Si un trozo no llega se cierra, para que falle y no se quede esperando. */
async function openUpload(id: string, bytes?: number): Promise<PDFDocumentProxy> {
  const box: { doc?: PDFDocumentProxy } = {};
  box.doc = await openPdf(await signedUrl(id), { bytes, onLost: () => void box.doc?.loadingTask.destroy() });
  return box.doc;
}
const message = (e: unknown, other: string) => (e instanceof Error && e.message ? e.message : other);

/** Elegir la imagen de una lámina (del dispositivo o del material), recortarla y crearla. */
export function DiagramSource({ courseId, topicId, topics, onCancel, onCreated }: { courseId: string; topicId: string | null; topics: TechniqueTopic[]; onCancel: () => void; onCreated: (d: Diagram) => void }) {
  const [uploads, setUploads] = useState<Upload[] | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [crop, setCrop] = useState<Box | null>(null);
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState(topicId ?? "");
  const [cover, setCover] = useState(true);
  const [pageText, setPageText] = useState("1");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  /** Solo vale la última imagen pedida: pasar páginas rápido no debe dejar una vieja. */
  const turn = useRef(0);
  const open = useRef<PDFDocumentProxy | null>(null);
  const shownUrl = useRef("");

  useEffect(() => {
    apiJson<{ uploads: Upload[] }>(`/api/courses/${courseId}/uploads`)
      .then((r) => setUploads(r.uploads.filter(usable)))
      .catch(() => setUploads([]));
    const turns = turn;
    return () => {
      turns.current = -1;
      void open.current?.loadingTask.destroy();
      URL.revokeObjectURL(shownUrl.current);
      // Next puede conservar esta pantalla y volver a mostrarla: sin documento no se puede seguir.
      open.current = null;
      setPicture(null);
      setOrigin(null);
      setBusy("");
    };
  }, [courseId]);

  async function show(next: Omit<Origin, "doc"> & { doc?: PDFDocumentProxy | null }, load: () => Promise<{ picture: Picture; doc: PDFDocumentProxy | null }>) {
    const mine = ++turn.current;
    setBusy("Abriendo…");
    setError("");
    try {
      const { picture: p, doc } = await load();
      if (turn.current !== mine) {
        URL.revokeObjectURL(p.url);
        if (doc && doc !== open.current) void doc.loadingTask.destroy();
        return;
      }
      if (doc !== open.current) void open.current?.loadingTask.destroy();
      open.current = doc;
      URL.revokeObjectURL(shownUrl.current);
      shownUrl.current = p.url;
      setPicture(p);
      setCrop(null);
      setOrigin({ ...next, doc });
      setPageText(String(next.page));
      const base = next.name.replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 100);
      setTitle(doc && doc.numPages > 1 ? `${base}, p. ${next.page}` : base);
      setBusy("");
    } catch (e) {
      if (turn.current !== mine) return;
      setError(message(e, "No pudimos abrir ese archivo."));
      setBusy("");
    }
  }
  const pickFile = (f: File) => void show({ name: f.name, uploadId: null, page: 1 }, async () => ({ picture: await pictureFromBlob(f), doc: null }));
  const pickUpload = (u: Upload) =>
    void show({ name: u.file_name, uploadId: u.id, bytes: u.bytes, page: 1 }, async () => {
      if (u.mime !== "application/pdf") {
        const res = await fetch(await signedUrl(u.id));
        if (!res.ok) throw new Error("No pudimos abrir ese archivo.");
        return { picture: await pictureFromBlob(await res.blob()), doc: null };
      }
      const doc = await openUpload(u.id, u.bytes);
      try {
        return { picture: await pictureFromPdf(doc, 1), doc };
      } catch (e) {
        void doc.loadingTask.destroy();
        throw e;
      }
    });
  /** Un PDF pide trozos al ir de página en página: si la URL firmada caducó, se vuelve a abrir con otra. */
  const goTo = (n: number) => {
    if (!origin?.doc) return;
    const { doc, uploadId } = origin;
    const page = Math.min(Math.max(1, n), doc.numPages);
    if (page === origin.page) return setPageText(String(page));
    void show({ ...origin, page }, async () => {
      try {
        return { picture: await pictureFromPdf(doc, page), doc };
      } catch (e) {
        if (!uploadId) throw e;
        const again = await openUpload(uploadId, origin.bytes);
        return { picture: await pictureFromPdf(again, page), doc: again };
      }
    });
  };

  const labels = picture ? findLabels(cropPieces(picture.pieces, crop ?? { x: 0, y: 0, w: 1, h: 1 })).slice(0, MAX_REGIONS) : [];

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!picture || !origin || busy) return;
    if (!title.trim()) return setError("Ponle un nombre a la lámina.");
    setBusy("Creando la lámina…");
    setError("");
    try {
      const image = await picture.render(crop);
      const form = new FormData();
      form.append("image", image, "lamina.jpg");
      form.append("meta", JSON.stringify({ title: title.trim(), topic_id: topic || null, upload_id: origin.uploadId, page: origin.doc ? origin.page : null, regions: cover ? labels.map(labelRegion) : [] }));
      const r = await apiJson<{ diagram: Diagram }>(`/api/courses/${courseId}/diagrams`, { method: "POST", body: form });
      onCreated(r.diagram);
    } catch (err) {
      setError(message(err, "No se pudo crear la lámina."));
      setBusy("");
    }
  }

  const problem = error && <p role="alert" className="text-red-800 dark:text-red-300">{error}</p>;
  if (!picture || !origin) {
    return (
      <section aria-labelledby="origen" className="flex flex-col gap-5">
        <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={onCancel}>Mis láminas</button>
        <h3 id="origen" className="text-xl font-bold">¿De dónde sale la imagen?</h3>
        {problem}
        <div role="status" className="empty:hidden">{busy}</div>
        <label className={`${btnPrimary} cursor-pointer self-start has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          Foto o imagen
          <input
            type="file"
            accept="image/*"
            disabled={busy !== ""}
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) pickFile(f);
            }}
          />
        </label>
        <p className={`max-w-prose text-sm ${muted}`}>Usa imágenes a las que tengas acceso legítimo y para tu estudio personal. Si son de un paciente, que no se le pueda identificar.</p>
        {uploads === null ? <ListSkeleton label="Cargando tu material…" rows={2} /> : uploads.length > 0 && (
          <div className="flex flex-col gap-3">
            <h4 className="text-lg font-bold">O de tu material</h4>
            <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
              {uploads.map((u) => (
                <li key={u.id}>
                  <button type="button" disabled={busy !== ""} onClick={() => pickUpload(u)} className="flex min-h-12 w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-60 dark:hover:bg-zinc-800/60">
                    <span className="min-w-0 font-serif font-semibold [overflow-wrap:anywhere]">{u.file_name}</span>
                    <span className={`shrink-0 text-sm ${muted}`}>{u.mime === "application/pdf" ? (u.pages === 1 ? "1 página" : `${u.pages ?? "?"} páginas`) : "Imagen"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  const pages = origin.doc?.numPages ?? 1;
  return (
    <form onSubmit={create} className="flex flex-col gap-5">
      <button type="button" className={`${linkBtn} min-h-11 self-start`} onClick={() => { turn.current++; setPicture(null); setOrigin(null); setBusy(""); setError(""); }}>Elegir otra imagen</button>
      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnSecondary} disabled={origin.page <= 1 || busy !== ""} onClick={() => goTo(origin.page - 1)}>Anterior</button>
          <label className="flex items-center gap-2">
            Página
            <input
              inputMode="numeric"
              value={pageText}
              onChange={(e) => setPageText(e.target.value.replace(/\D/g, ""))}
              onBlur={() => goTo(Number(pageText) || origin.page)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                goTo(Number(pageText) || origin.page);
              }}
              className={`${field} max-w-20 text-center`}
            />
            <span className="whitespace-nowrap">de {pages}</span>
          </label>
          <button type="button" className={btnSecondary} disabled={origin.page >= pages || busy !== ""} onClick={() => goTo(origin.page + 1)}>Siguiente</button>
        </div>
      )}
      <p className="max-w-prose">{crop ? "Se usará lo que está dentro del marco." : "Se usará la imagen entera. Para quedarte solo con la figura, arrastra un marco alrededor."} {crop && <button type="button" className={linkBtn} onClick={() => setCrop(null)}>Usarla entera</button>}</p>
      <BoxStage
        src={picture.url}
        alt={origin.doc ? `Página ${origin.page} de ${origin.name}` : origin.name}
        width={picture.width}
        height={picture.height}
        boxes={crop ? [{ id: "marco", name: "Marco de recorte", ...crop }] : []}
        selected={crop ? "marco" : null}
        onSelect={() => undefined}
        onDraw={setCrop}
        onChange={(_, b) => setCrop(b)}
        onDelete={() => setCrop(null)}
        boxClass={() => "border-3 border-franja shadow-[0_0_0_9999px_rgb(10_27_40/0.55)]"}
      />
      {labels.length > 0 && (
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} className="mt-1" />
          <span>{labels.length === 1 ? "Tapar el rótulo que encontramos" : `Tapar los ${labels.length} rótulos que encontramos`} <span className={muted}>(luego puedes quitar o agregar)</span></span>
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 font-semibold">
          Nombre
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={`${field} font-normal`} />
        </label>
        {topics.length > 0 && (
          <label className="flex flex-col gap-1.5 font-semibold">
            Tema
            <select value={topic} onChange={(e) => setTopic(e.target.value)} className={`${field} font-normal`}>
              <option value="">Sin tema</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {problem}
      <button type="submit" disabled={busy !== ""} className={`${btnPrimary} self-start`}>{busy || "Crear la lámina"}</button>
    </form>
  );
}
