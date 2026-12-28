"use client";

import { useRef, useState, type FormEvent } from "react";
import { Notice, Submit } from "@/components/form";
import { Icon } from "@/components/icons";
import { card, field, muted } from "@/components/styles";
import { ACCEPT, api, ApiError, formatBytes, KIND_LABELS, MAX_BYTES, type Upload, type UploadKind } from "./api";

const RIGHTS_TEXT =
  "Declaro que tengo acceso legítimo a este material (por compra, préstamo o entrega del curso) y que lo usaré solo para mi estudio personal.";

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

export function UploadForm({ courseId, onUploaded }: { courseId: string; onUploaded: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<UploadKind>("apuntes");
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [rights, setRights] = useState(false);
  const [errors, setErrors] = useState<{ file?: string; rights?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const needsRights = kind === "libro" || kind === "examen";
  const busy = progress !== null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setOkMsg(null);
    const file = fileRef.current?.files?.[0];
    const next: { file?: string; rights?: string } = {};
    if (!file) next.file = "Elige un archivo para subir.";
    else if (file.size > MAX_BYTES) next.file = `El archivo pesa ${formatBytes(file.size)} y supera el máximo de 50 MB.`;
    else if (file.size === 0) next.file = "El archivo está vacío.";
    if (needsRights && !rights) next.rights = "Para subir un libro o un examen debes marcar esta declaración; sin ella no podemos recibir el archivo.";
    setErrors(next);
    if (next.file || next.rights || !file) return;

    setProgress(0);
    let uploadId: string | null = null;
    try {
      const r = await api<{ upload: Upload; upload_url: string }>(`/api/courses/${courseId}/uploads`, {
        method: "POST",
        body: JSON.stringify({ file_name: file.name, bytes: file.size, kind, rights_accepted: needsRights ? rights : false }),
      });
      uploadId = r.upload.id;
      try {
        await putFile(r.upload_url, file, setProgress);
      } catch (err) {
        await api(`/api/uploads/${uploadId}`, { method: "DELETE" }).catch(() => undefined);
        throw err;
      }
      await api(`/api/uploads/${uploadId}/complete`, { method: "POST" });
      setOkMsg(`«${file.name}» se subió y quedó en cola para procesarse.`);
      if (fileRef.current) fileRef.current.value = "";
      setPicked(null);
      setRights(false);
      onUploaded();
    } catch (err) {
      setFormError(err instanceof ApiError || err instanceof Error ? err.message : "No se pudo subir el archivo.");
      onUploaded();
    } finally {
      setProgress(null);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className={`${card} flex flex-col gap-4 p-4 sm:p-6`}>
      {formError && <Notice>{formError}</Notice>}
      <div role="status" className="empty:hidden">{okMsg && <Notice ok>{okMsg}</Notice>}</div>
      <div className="flex flex-col gap-1">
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
            if (busy || !fileRef.current || !e.dataTransfer.files.length) return;
            // Solo el primero: cada archivo lleva su propio tipo de material.
            const one = new DataTransfer();
            one.items.add(e.dataTransfer.files[0]);
            fileRef.current.files = one.files;
            setPicked(e.dataTransfer.files[0].name);
          }}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 has-disabled:cursor-not-allowed has-disabled:opacity-60 ${over ? "border-blue-500 bg-blue-50 dark:bg-blue-950" : errors.file ? "border-red-700 dark:border-red-400" : "border-zinc-400 hover:border-blue-500 hover:bg-blue-50 dark:border-zinc-500 dark:hover:bg-zinc-800"}`}
        >
          <span className="text-blue-700 dark:text-blue-300"><Icon name="subir" size={30} /></span>
          <span className="text-lg font-bold [overflow-wrap:anywhere]">{picked ?? "Elige un archivo"}</span>
          <span id="file-hint" className={`text-[0.95rem] ${muted}`}>
            {picked ? "Toca para cambiarlo." : <><span className="hidden pointer-fine:inline">O arrástralo aquí. </span>PDF, Word, PowerPoint, texto o foto, hasta 50 MB.</>}
          </span>
          <input
            ref={fileRef}
            id="file"
            type="file"
            accept={ACCEPT}
            disabled={busy}
            onChange={(e) => setPicked(e.target.files?.[0]?.name ?? null)}
            aria-invalid={errors.file ? true : undefined}
            aria-describedby={`file-hint${errors.file ? " file-error" : ""}`}
            className="sr-only"
          />
        </label>
        <p id="file-error" role="alert" className="text-sm text-red-700 dark:text-red-300">{errors.file}</p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="kind" className="font-semibold">Tipo de material</label>
        <select id="kind" value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as UploadKind)} className={field}>
          {(Object.keys(KIND_LABELS) as UploadKind[]).map((k) => (
            <option key={k} value={k}>{KIND_LABELS[k]}</option>
          ))}
        </select>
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
      <p className={`text-[0.95rem] ${muted}`}>
        Si son apuntes de medicina, no incluyas nombres ni datos que identifiquen a pacientes.
      </p>
      {busy && (
        <div>
          <label htmlFor="upload-progress" className="text-sm">Subiendo… {progress}%</label>
          <progress id="upload-progress" max={100} value={progress ?? 0} className="block w-full" />
        </div>
      )}
      <div>
        <Submit pending={busy}>Subir material</Submit>
      </div>
      <p className={`text-[0.95rem] ${muted}`}>
        Tu material es privado: solo tú lo ves y nunca se usa para entrenar modelos.
      </p>
    </form>
  );
}
