"use client";

import { useRef, useState, type FormEvent } from "react";
import { Notice, Submit } from "@/components/form";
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
      setRights(false);
      onUploaded();
    } catch (err) {
      setFormError(err instanceof ApiError || err instanceof Error ? err.message : "No se pudo subir el archivo.");
      onUploaded();
    } finally {
      setProgress(null);
    }
  }

  const inputCls =
    "rounded-md border border-zinc-400 bg-transparent px-3 py-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 aria-[invalid=true]:border-red-700";
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {formError && <Notice>{formError}</Notice>}
      <div role="status">{okMsg && <Notice ok>{okMsg}</Notice>}</div>
      <div className="flex flex-col gap-1">
        <label htmlFor="file" className="font-medium">Archivo</label>
        <input
          ref={fileRef}
          id="file"
          type="file"
          accept={ACCEPT}
          disabled={busy}
          aria-invalid={errors.file ? true : undefined}
          aria-describedby={`file-hint${errors.file ? " file-error" : ""}`}
          className={inputCls}
        />
        <p id="file-hint" className="text-sm text-zinc-600 dark:text-zinc-400">PDF, DOCX, PPTX, TXT, MD, PNG o JPG. Máximo 50 MB.</p>
        <p id="file-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{errors.file}</p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="kind" className="font-medium">Tipo de material</label>
        <select id="kind" value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as UploadKind)} className={`${inputCls} bg-white dark:bg-zinc-900`}>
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
              className="mt-1 size-4 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600"
            />
            <label htmlFor="rights">{RIGHTS_TEXT}</label>
          </div>
          <p id="rights-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{errors.rights}</p>
        </div>
      )}
      <p className="rounded-md border border-amber-700 p-3 text-sm">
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
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Tu material es privado: solo tú lo ves y nunca se usa para entrenar modelos.
      </p>
    </form>
  );
}
