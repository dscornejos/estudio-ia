"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/form";
import { api, errorMessage, formatBytes, isActive, KIND_LABELS, STATUS_LABELS, type Course, type Upload } from "@/components/material/api";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { SearchPanel } from "@/components/material/search-panel";
import { UploadForm } from "@/components/material/upload-form";

type Storage = { used_bytes: number; quota_bytes: number };
const linkBtn = "underline focus:outline-2 focus:outline-offset-2 focus:outline-blue-600";

export function CourseView({ courseId }: { courseId: string }) {
  const [course, setCourse] = useState<Course | null>(null);
  const [courseError, setCourseError] = useState<{ msg: string; notFound: boolean } | null>(null);
  const [uploads, setUploads] = useState<Upload[] | null>(null);
  const [storage, setStorage] = useState<Storage | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [delUpload, setDelUpload] = useState<Upload | null>(null);
  const [delCourse, setDelCourse] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadUploads = useCallback(async () => {
    try {
      const r = await api<{ uploads: Upload[]; storage: Storage }>(`/api/courses/${courseId}/uploads`);
      setUploads(r.uploads);
      setStorage(r.storage);
      setListError(null);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "No pudimos cargar los archivos.");
    }
  }, [courseId]);

  useEffect(() => {
    let cancelled = false;
    api<{ course: Course }>(`/api/courses/${courseId}`)
      .then((r) => !cancelled && setCourse(r.course))
      .catch((e: Error & { status?: number }) => !cancelled && setCourseError({ msg: e.message, notFound: e.status === 404 }));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadUploads();
    return () => {
      cancelled = true;
    };
  }, [courseId, loadUploads]);

  const polling = uploads?.some((u) => isActive(u.status)) ?? false;
  useEffect(() => {
    if (!polling) return;
    timer.current = setTimeout(() => void loadUploads(), 3000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [polling, uploads, loadUploads]);

  async function download(u: Upload) {
    setActionError(null);
    try {
      const r = await api<{ url: string }>(`/api/uploads/${u.id}/download`);
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "No pudimos preparar la descarga.");
    }
  }

  async function confirmDelete() {
    setDelBusy(true);
    setDelError(null);
    try {
      if (delCourse) {
        await api(`/api/courses/${courseId}`, { method: "DELETE" });
        router.push("/materias");
        return;
      }
      if (delUpload) {
        await api(`/api/uploads/${delUpload.id}`, { method: "DELETE" });
        setDelUpload(null);
        await loadUploads();
      }
    } catch (e) {
      setDelError(e instanceof Error ? e.message : "No se pudo borrar.");
    } finally {
      setDelBusy(false);
    }
  }
  function closeDialogs() {
    setDelUpload(null);
    setDelCourse(false);
    setDelError(null);
  }

  if (courseError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-semibold">{courseError.notFound ? "No encontramos esta materia" : "No pudimos abrir la materia"}</h1>
        <Notice>{courseError.msg}</Notice>
        <Link href="/materias" className="underline">Volver a mis materias</Link>
      </div>
    );
  }

  const pct = storage ? Math.min(100, Math.round((storage.used_bytes / storage.quota_bytes) * 100)) : 0;
  return (
    <>
      <div>
        <Link href="/materias" className={`${linkBtn} text-sm`}>← Mis materias</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{course ? course.name : "Cargando…"}</h1>
      </div>

      <section aria-labelledby="subir" className="flex flex-col gap-3">
        <h2 id="subir" className="text-lg font-medium">Subir material</h2>
        <UploadForm courseId={courseId} onUploaded={() => void loadUploads()} />
      </section>

      <section aria-labelledby="archivos" className="flex flex-col gap-3">
        <h2 id="archivos" className="text-lg font-medium">Archivos</h2>
        {storage && (
          <div>
            <label htmlFor="cuota" className="text-sm">
              {formatBytes(storage.used_bytes)} de {formatBytes(storage.quota_bytes)} usados
            </label>
            <progress id="cuota" max={storage.quota_bytes} value={storage.used_bytes} className="block w-full" aria-label={`Espacio usado: ${pct}%`} />
          </div>
        )}
        {actionError && <Notice>{actionError}</Notice>}
        {listError ? (
          <div className="flex flex-col items-start gap-2">
            <Notice>{listError}</Notice>
            <button type="button" onClick={() => void loadUploads()} className={linkBtn}>Reintentar</button>
          </div>
        ) : uploads === null ? (
          <p role="status">Cargando archivos…</p>
        ) : uploads.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-400 p-6 text-center">
            <p className="font-medium">Todavía no hay material</p>
            <p className="text-zinc-600 dark:text-zinc-400">Sube tus notas, libro, sílabo o un examen pasado.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {uploads.map((u) => (
              <li key={u.id} className="flex flex-col gap-2 rounded-md border border-zinc-300 p-4 dark:border-zinc-700">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="break-all font-medium">{u.file_name}</span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    {KIND_LABELS[u.kind]} · {formatBytes(u.bytes)}
                    {u.pages ? ` · ${u.pages} pág.` : ""}
                  </span>
                </div>
                <p role="status" aria-live="polite" className="text-sm">
                  <span className="font-medium">{STATUS_LABELS[u.status]}</span>
                  {(u.status === "error" || u.status === "cuarentena" || u.status === "bloqueado") && ` — ${errorMessage(u.error_code)}`}
                  {u.status === "listo" && (u.ocr_pages ?? 0) > 0 && (
                    <span className="block text-amber-800 dark:text-amber-300">
                      {u.ocr_pages} páginas sin texto (escaneadas) quedan pendientes de reconocimiento de texto
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-4 text-sm">
                  {u.status === "listo" && (
                    <>
                      <a href={`/materias/${courseId}/archivos/${u.id}`} className={linkBtn}>
                        Ver texto<span className="sr-only"> de {u.file_name}</span>
                      </a>
                      <button type="button" onClick={() => void download(u)} className={linkBtn}>
                        Descargar<span className="sr-only"> {u.file_name}</span>
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => setDelUpload(u)} className={`${linkBtn} text-red-700 dark:text-red-400`}>
                    Borrar<span className="sr-only"> {u.file_name}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="buscar" className="flex flex-col gap-3">
        <h2 id="buscar" className="text-lg font-medium">Buscar</h2>
        <SearchPanel courseId={courseId} />
      </section>

      <section aria-labelledby="peligro" className="flex flex-col gap-3">
        <h2 id="peligro" className="text-lg font-medium">Borrar materia</h2>
        <p className="text-zinc-700 dark:text-zinc-300">Se borrarán la materia y todo su material.</p>
        <div>
          <button type="button" onClick={() => setDelCourse(true)} className="rounded-md border border-red-700 px-4 py-2 font-medium text-red-700 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 dark:text-red-400">
            Borrar esta materia
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={delUpload !== null || delCourse}
        title={delCourse ? "¿Borrar la materia?" : "¿Borrar el archivo?"}
        confirmLabel={delCourse ? "Borrar materia" : "Borrar archivo"}
        busy={delBusy}
        error={delError}
        onConfirm={() => void confirmDelete()}
        onCancel={closeDialogs}
      >
        {delCourse ? (
          <p>Se borrará la materia «{course?.name}» con todos sus archivos, su texto y sus citas. No se puede deshacer.</p>
        ) : (
          <p>Se borrará el archivo, su texto y sus citas. No se puede deshacer.</p>
        )}
      </ConfirmDialog>
    </>
  );
}
