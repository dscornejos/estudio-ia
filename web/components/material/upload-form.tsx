"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Notice, Submit } from "@/components/form";
import { Icon } from "@/components/icons";
import { btnSecondary, card, field, linkBtn, muted } from "@/components/styles";
import { hasUploadExtension, howToConvert } from "@/lib/material/kinds";
import { photosToPdf } from "@/lib/material/photo-pdf";
import { isPhoto, photoToJpeg } from "@/lib/material/photos";
import { ACCEPT, api, completeUpload, formatBytes, KIND_LABELS, MAX_BYTES, type Upload, type UploadKind } from "./api";

const RIGHTS_TEXT =
  "Declaro que tengo acceso legítimo a este material (por compra, préstamo o entrega del curso) y que lo usaré solo para mi estudio personal.";
const MAX_PHOTOS = 60;
const MAX_FILES = 20;

type Photo = { id: string; name: string; blob: Blob; url: string };
type Doc = { id: string; file: File };

function putFile(url: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("cacheControl", "3600");
    fd.append("", file);
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("No se pudo subir el archivo. Inténtalo de nuevo.")));
    xhr.onerror = () => reject(new Error("Falló la conexión durante la subida. Inténtalo de nuevo."));
    xhr.send(fd);
  });
}

/** Por qué no se puede agregar un archivo; null si se puede. */
function problemWith(file: File): string | null {
  if (!hasUploadExtension(file.name)) return `«${file.name}» no se puede subir. ${howToConvert(file.name)}`;
  if (file.size === 0) return `«${file.name}» está vacío.`;
  if (file.size > MAX_BYTES) return `«${file.name}» pesa ${formatBytes(file.size)} y el máximo es 50 MB. Divídelo en partes y súbelas por separado.`;
  return null;
}

/** Nombre de archivo a partir de lo que escribió la persona. */
const safeName = (s: string, ext: string) => `${s.replace(/[\u0000-\u001f/\\]/g, " ").trim().slice(0, 120)}${ext}`;
const today = () => new Date().toLocaleDateString("es", { day: "numeric", month: "long" });

/**
 * Subir material: varios archivos a la vez, fotos que se juntan en un solo documento (una página por foto) o
 * texto pegado. onUploaded recibe qué se subió, o nada si algo falló y el formulario debe seguir abierto.
 */
export function UploadForm({ courseId, onUploaded }: { courseId: string; onUploaded: (sent?: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<UploadKind>("apuntes");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photosName, setPhotosName] = useState("");
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [pastedName, setPastedName] = useState("");
  const [preparing, setPreparing] = useState(0);
  const [over, setOver] = useState(false);
  const [rights, setRights] = useState(false);
  const [errors, setErrors] = useState<{ file?: string[]; rights?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ at: number; of: number; pct: number } | null>(null);
  const needsRights = kind === "libro" || kind === "examen";
  const busy = progress !== null;
  const text = pasting ? pasted.trim() : "";
  const count = docs.length + (photos.length ? 1 : 0) + (text ? 1 : 0);

  // Las miniaturas ocupan memoria hasta que se sueltan.
  const alive = useRef<Photo[]>([]);
  useEffect(() => {
    for (const p of alive.current) if (!photos.includes(p)) URL.revokeObjectURL(p.url);
    alive.current = photos;
  }, [photos]);

  async function add(list: FileList | null) {
    const files = [...(list ?? [])];
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
    if (files.length === 0) return;
    setFormError(null);
    const problems: string[] = [];
    const images = files.filter(isPhoto);
    const others: Doc[] = [];
    for (const file of files.filter((f) => !isPhoto(f))) {
      const problem = problemWith(file);
      if (problem) problems.push(problem);
      else others.push({ id: crypto.randomUUID(), file });
    }
    const roomFiles = MAX_FILES - docs.length;
    if (others.length > roomFiles) problems.push(`Puedes subir hasta ${MAX_FILES} archivos a la vez. Sube estos y sigue con el resto.`);
    setDocs((d) => [...d, ...others.slice(0, roomFiles)]);
    const roomPhotos = MAX_PHOTOS - photos.length - preparing;
    if (images.length > roomPhotos) problems.push(`Caben hasta ${MAX_PHOTOS} fotos por documento. Sube estas y sigue con el resto.`);
    setErrors({ file: problems });
    // De una en una: abrir muchas fotos de 12 MP a la vez agota la memoria de un celular.
    const queue = images.slice(0, Math.max(0, roomPhotos));
    setPreparing((n) => n + queue.length);
    for (const file of queue) {
      try {
        const blob = await photoToJpeg(file);
        const photo = { id: crypto.randomUUID(), name: file.name, blob, url: URL.createObjectURL(blob) };
        setPhotos((p) => [...p, photo]);
      } catch {
        setErrors((e) => ({ ...e, file: [...(e.file ?? []), `No pudimos abrir la foto «${file.name}». Guárdala como JPG y agrégala otra vez.`] }));
      } finally {
        setPreparing((n) => n - 1);
      }
    }
  }

  function move(i: number, by: number) {
    setPhotos((p) => {
      const next = [...p];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  }

  async function send(file: File, onProgress: (pct: number) => void) {
    const r = await api<{ upload: Upload; upload_url: string }>(`/api/courses/${courseId}/uploads`, {
      method: "POST",
      body: JSON.stringify({ file_name: file.name, bytes: file.size, kind, rights_accepted: needsRights ? rights : false }),
    });
    try {
      await putFile(r.upload_url, file, onProgress);
    } catch (err) {
      await api(`/api/uploads/${r.upload.id}`, { method: "DELETE" }).catch(() => undefined);
      throw err;
    }
    await completeUpload(r.upload.id);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const next: { file?: string[]; rights?: string } = {};
    if (count === 0) next.file = [pasting ? "Pega el texto o elige un archivo." : "Elige un archivo para subir."];
    if (needsRights && !rights) next.rights = "Para subir un libro o un examen debes marcar esta declaración; sin ella no podemos recibir el archivo.";
    setErrors(next);
    if (next.file || next.rights) return;

    setProgress({ at: 1, of: count, pct: 0 });
    try {
      // Cada uno se quita de la lista al llegar: si algo falla, reintentar no repite los demás.
      const jobs: { file: File; done: () => void }[] = docs.map((d) => ({ file: d.file, done: () => setDocs((all) => all.filter((x) => x !== d)) }));
      if (photos.length) {
        const pdf = photosToPdf(await Promise.all(photos.map(async (p) => new Uint8Array(await p.blob.arrayBuffer()))));
        const name = safeName(photosName || (photos.length === 1 ? photos[0].name.replace(/\.\w+$/, "") : `Fotos del ${today()}`), ".pdf");
        const file = new File([pdf], name, { type: "application/pdf" });
        if (file.size > MAX_BYTES) throw new Error("Las fotos juntas pasan de 50 MB. Quita algunas y súbelas en otro documento.");
        jobs.push({ file, done: () => (setPhotos([]), setPhotosName("")) });
      }
      if (text) {
        const name = safeName(pastedName || text.split("\n")[0].slice(0, 60) || "Texto pegado", ".txt");
        jobs.push({ file: new File([text], name, { type: "text/plain" }), done: () => (setPasted(""), setPastedName(""), setPasting(false)) });
      }
      for (const [i, job] of jobs.entries()) {
        setProgress({ at: i + 1, of: jobs.length, pct: 0 });
        await send(job.file, (pct) => setProgress({ at: i + 1, of: jobs.length, pct }));
        job.done();
      }
      setRights(false);
      onUploaded(jobs.length === 1 ? `«${jobs[0].file.name}» se subió.` : `Se subieron ${jobs.length} archivos.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo subir el archivo.");
      onUploaded();
    } finally {
      setProgress(null);
    }
  }

  const small = `${linkBtn} min-h-8 text-[0.95rem] disabled:opacity-40`;
  return (
    <form onSubmit={onSubmit} noValidate className={`${card} flex flex-col gap-4 p-4 sm:p-6`}>
      {formError && <Notice>{formError}</Notice>}
      <div className="flex flex-col gap-3">
        <label
          htmlFor="file"
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (!busy) void add(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 ${count || preparing ? "py-4" : "py-7"} text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 has-disabled:cursor-not-allowed has-disabled:opacity-60 ${over ? "border-blue-500 bg-blue-50 dark:bg-blue-950" : errors.file?.length ? "border-red-700 dark:border-red-400" : "border-zinc-400 hover:border-blue-500 hover:bg-blue-50 dark:border-zinc-500 dark:hover:bg-zinc-800"}`}
        >
          <span className="text-blue-700 dark:text-blue-300"><Icon name="subir" size={30} /></span>
          <span className="text-lg font-bold">{count || preparing ? "Agregar más" : "Elige archivos o fotos"}</span>
          <span id="file-hint" className={`text-[0.95rem] ${muted}`}>
            <span className="hidden pointer-fine:inline">O arrástralos aquí. </span>PDF, Word, PowerPoint, texto o fotos, hasta 50 MB cada uno.
          </span>
          <input
            ref={fileRef}
            id="file"
            type="file"
            multiple
            accept={ACCEPT}
            disabled={busy}
            onChange={(e) => void add(e.target.files)}
            aria-invalid={errors.file?.length ? true : undefined}
            aria-describedby={`file-hint${errors.file?.length ? " file-error" : ""}`}
            className="sr-only"
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <span className="hidden grow pointer-coarse:flex"><button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className={`${btnSecondary} grow`}>Tomar foto</button></span>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden data-camara onChange={(e) => void add(e.target.files)} />
          <button type="button" disabled={busy} aria-expanded={pasting} aria-controls="pegar" onClick={() => setPasting(!pasting)} className={`${btnSecondary} grow sm:grow-0`}>{pasting ? "Quitar el texto" : "Pegar texto"}</button>
        </div>
        <div id="file-error" role="alert" className="flex flex-col gap-1 text-[0.95rem] text-red-700 empty:hidden dark:text-red-300">
          {errors.file?.map((m) => <p key={m} className="[overflow-wrap:anywhere]">{m}</p>)}
        </div>
      </div>

      {docs.length > 0 && (
        <ul aria-label="Archivos elegidos" className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {docs.map((d) => (
            <li key={d.id} className="flex items-baseline justify-between gap-4 py-2">
              <span className="min-w-0"><span className="font-serif font-semibold [overflow-wrap:anywhere]">{d.file.name}</span> <span className={`text-[0.95rem] whitespace-nowrap ${muted}`}>{formatBytes(d.file.size)}</span></span>
              <button type="button" disabled={busy} className={small} onClick={() => setDocs(docs.filter((x) => x !== d))}>Quitar<span className="sr-only"> {d.file.name}</span></button>
            </li>
          ))}
        </ul>
      )}

      <p role="status" className={`${muted} empty:hidden`}>{preparing > 0 && (preparing === 1 ? "Preparando la foto…" : `Preparando ${preparing} fotos…`)}</p>
      {photos.length > 0 && (
        <fieldset disabled={busy} className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold">{photos.length === 1 ? "1 foto" : `${photos.length} fotos, en un solo documento`}</legend>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((p, i) => (
              <li key={p.id} className="flex flex-col gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`Página ${i + 1}: ${p.name}`} className="aspect-[3/4] w-full rounded-md border border-zinc-300 bg-zinc-100 object-contain dark:border-zinc-600 dark:bg-zinc-800" />
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[0.95rem] font-semibold tabular-nums">{i + 1}</span>
                  {photos.length > 1 && (
                    <span className="flex">
                      <button type="button" aria-label={`Mover antes la página ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)} className="grid size-9 place-items-center disabled:opacity-30"><Icon name="atras" size={20} /></button>
                      <button type="button" aria-label={`Mover después la página ${i + 1}`} disabled={i === photos.length - 1} onClick={() => move(i, 1)} className="grid size-9 rotate-180 place-items-center disabled:opacity-30"><Icon name="atras" size={20} /></button>
                    </span>
                  )}
                  <button type="button" className={small} onClick={() => setPhotos(photos.filter((x) => x !== p))}>Quitar<span className="sr-only"> la página {i + 1}</span></button>
                </div>
              </li>
            ))}
          </ol>
          <p className={`text-[0.95rem] ${muted}`}>Para que se lean bien: una hoja por foto, entera, de frente y sin sombras.</p>
          <div className="flex flex-col gap-1">
            <label htmlFor="photos-name" className="font-semibold">Nombre del documento <span className={`font-normal ${muted}`}>(opcional)</span></label>
            <input id="photos-name" value={photosName} maxLength={120} onChange={(e) => setPhotosName(e.target.value)} placeholder={photos.length > 1 ? `Fotos del ${today()}` : undefined} className={field} />
          </div>
        </fieldset>
      )}

      <div id="pegar" hidden={!pasting}>
        <fieldset disabled={busy} className="flex flex-col gap-3">
          <legend className="sr-only">Texto pegado</legend>
          <div className="flex flex-col gap-1">
            <label htmlFor="pasted" className="font-semibold">Pega tu texto</label>
            <textarea id="pasted" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={7} className={`${field} font-serif`} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="pasted-name" className="font-semibold">Título <span className={`font-normal ${muted}`}>(opcional)</span></label>
            <input id="pasted-name" value={pastedName} maxLength={120} onChange={(e) => setPastedName(e.target.value)} className={field} />
          </div>
        </fieldset>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="kind" className="font-semibold">Tipo de material</label>
        <select id="kind" value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as UploadKind)} className={field}>
          {(Object.keys(KIND_LABELS) as UploadKind[]).map((k) => (
            <option key={k} value={k}>{KIND_LABELS[k]}</option>
          ))}
        </select>
        {count > 1 && <p className={`text-[0.95rem] ${muted}`}>Vale para todo lo que elegiste. Si hay de varios tipos, súbelos por separado.</p>}
      </div>
      {needsRights && (
        <div className="flex flex-col gap-1">
          <div className="flex items-start gap-2">
            <input
              id="rights"
              type="checkbox"
              checked={rights}
              disabled={busy}
              onChange={(e) => setRights(e.target.checked)}
              aria-invalid={errors.rights ? true : undefined}
              aria-describedby={errors.rights ? "rights-error" : undefined}
              className="mt-1"
            />
            <label htmlFor="rights">{RIGHTS_TEXT}</label>
          </div>
          <p id="rights-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{errors.rights}</p>
        </div>
      )}
      {progress && (
        <div>
          <label htmlFor="upload-progress" className="text-sm">{progress.of > 1 ? `Subiendo ${progress.at} de ${progress.of}…` : "Subiendo…"} {progress.pct}%</label>
          <progress id="upload-progress" max={100} value={progress.pct} className="block w-full" />
        </div>
      )}
      <div>
        <Submit pending={busy || preparing > 0}>Subir material</Submit>
      </div>
      <p className={`text-[0.95rem] ${muted}`}>
        Tu material es privado: solo tú lo ves y nunca se usa para entrenar modelos. Si son apuntes de medicina, quita los nombres y datos de pacientes.
      </p>
    </form>
  );
}
