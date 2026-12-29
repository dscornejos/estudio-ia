"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/form";
import { Icon } from "@/components/icons";
import { api, errorMessage, formatBytes, isActive, KIND_LABELS, readingStatus, STATUS_LABELS, type Course, type Upload } from "@/components/material/api";
import { ConfirmDialog } from "@/components/material/confirm-dialog";
import { SectionTitle } from "@/components/study/section-title";
import { SearchPanel } from "@/components/material/search-panel";
import { hasText } from "@/lib/study/material-status";
import { btnPrimary, btnSecondary, card, linkBtn, ListSkeleton, muted } from "@/components/study-ui";
import { UploadForm } from "@/components/material/upload-form";

const STATUS_TONE: Partial<Record<Upload["status"], string>> = {
  listo: "text-blue-700 dark:text-blue-300",
  error: "text-red-700 dark:text-red-300",
  cuarentena: "text-red-700 dark:text-red-300",
  bloqueado: "text-red-700 dark:text-red-300",
};

/** Pasado este tiempo se dice que va lento, para que nadie suba lo mismo otra vez. */
const SLOW_MS = 10 * 60_000;

/** El modelo lee varias páginas por llamada (PAGES_PER_CALL en lib/ocr/vision.ts). */
const aiCalls = (pages: number) => (pages <= 8 ? "1 llamada" : `unas ${Math.ceil(pages / 8)} llamadas`);

type Storage = { used_bytes: number; quota_bytes: number };

/** Material de una materia: subida, archivos, búsqueda y borrado. Va dentro de /estudio/[cursoId], que pone el título. */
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
  /** Formulario abierto cuando ya hay archivos. */
  const [adding, setAdding] = useState(false);
  /** Archivo para el que se está pidiendo la lectura con IA. */
  const [asking, setAsking] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  /** Archivos que llevan demasiado esperando: se calcula al consultar, no al pintar. */
  const [slow, setSlow] = useState<string[]>([]);
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadUploads = useCallback(async () => {
    try {
      const r = await api<{ uploads: Upload[]; storage: Storage }>(`/api/courses/${courseId}/uploads`);
      setUploads(r.uploads);
      setSlow(r.uploads.filter((u) => isActive(u.status) && Date.now() - Date.parse(u.created_at) > SLOW_MS).map((u) => u.id));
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

  const processing = uploads?.some((u) => isActive(u.status)) ?? false;
  const polling = processing || (uploads?.some((u) => u.ocr?.active && !u.ocr.resume_at) ?? false);
  useEffect(() => {
    if (!polling) return;
    timer.current = setTimeout(() => void loadUploads(), 3000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [polling, uploads, loadUploads]);

  const any = (uploads?.length ?? 0) > 0;
  // Una foto o un escaneo está listo antes de leerse: sirve para estudiar cuando ya tiene texto.
  const ready = uploads?.some((u) => u.status === "listo" && hasText(u)) ?? false;
  // Al quedar listo el primer archivo, el menú del curso deja de pedir material.
  const hadReady = useRef<boolean | null>(null);
  useEffect(() => {
    if (uploads === null) return;
    if (hadReady.current === false && ready) router.refresh();
    hadReady.current = ready;
  }, [uploads, ready, router]);

  async function download(u: Upload) {
    setActionError(null);
    try {
      const r = await api<{ url: string }>(`/api/uploads/${u.id}/download`);
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "No pudimos preparar la descarga.");
    }
  }

  /** Lee con IA las páginas que el lector local no entendió. */
  async function readWithAi(u: Upload) {
    setActionError(null);
    setAsking(u.id);
    try {
      await api(`/api/uploads/${u.id}/ocr`, { method: "POST" });
      await loadUploads();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "No pudimos pedir la lectura.");
    } finally {
      setAsking(null);
    }
  }

  async function confirmDelete() {
    setDelBusy(true);
    setDelError(null);
    try {
      if (delCourse) {
        await api(`/api/courses/${courseId}`, { method: "DELETE" });
        router.push("/estudio");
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
        <h2 className="text-2xl font-bold">{courseError.notFound ? "No encontramos esta materia" : "No pudimos abrir la materia"}</h2>
        <Notice>{courseError.msg}</Notice>
        <Link href="/estudio" className={linkBtn}>Volver a mis cursos</Link>
      </div>
    );
  }

  const pct = storage ? Math.min(100, Math.round((storage.used_bytes / storage.quota_bytes) * 100)) : 0;
  return (
    <>
      <section aria-labelledby="archivos" className="flex flex-col gap-4">
        <SectionTitle id="archivos" courseId={courseId} pair="material" at="material" />
        {/* Sin archivos, subir es lo único que hay que hacer; con archivos, primero van ellos. Un solo formulario, para no perder el avance. */}
        {uploads !== null && !listError && (
          <div className="flex flex-col gap-3">
            {any ? (
              <button type="button" className={`${btnSecondary} w-full sm:w-auto sm:self-start`} aria-expanded={adding} aria-controls="subir" onClick={() => { setAdding((v) => !v); setSent(null); }}>
                {adding ? "Cerrar" : <><Icon name="subir" size={20} />Subir más material</>}
              </button>
            ) : (
              <p className={`max-w-prose text-lg ${muted}`}>De aquí salen tus flashcards, ejercicios y simulacros. Empieza con lo que tengas a mano.</p>
            )}
            <div id="subir" hidden={any && !adding}>
              {/* Si salió bien, se cierra para que se vea el archivo; si no, queda abierto con el motivo. */}
              <UploadForm courseId={courseId} onUploaded={(done) => { setAdding(!done); setSent(done ?? null); void loadUploads(); }} />
            </div>
          </div>
        )}
        <div role="status" className="empty:hidden">{sent && <Notice ok>{sent}</Notice>}</div>
        {processing && (
          <p className="max-w-prose">
            Estamos leyendo tu material. Suele tardar unos minutos y puedes salir de esta página.
            {course && !course.exam_date && <>{" "}Mientras tanto, <Link href={`/estudio/${courseId}/plan`} className={linkBtn}>pon la fecha de tu examen</Link>.</>}
          </p>
        )}
        {actionError && <Notice>{actionError}</Notice>}
        {listError ? (
          <div className="flex flex-col items-start gap-2">
            <Notice>{listError}</Notice>
            <button type="button" onClick={() => void loadUploads()} className={linkBtn}>Reintentar</button>
          </div>
        ) : uploads === null ? (
          <ListSkeleton label="Cargando archivos…" />
        ) : uploads.length === 0 ? null : (
          <ul className={`${card} divide-y divide-zinc-200 dark:divide-zinc-700`}>
            {uploads.map((u) => {
              const reading = readingStatus(u);
              return (
              <li key={u.id} className="flex flex-col gap-1.5 p-4 sm:px-5">
                <p className="font-serif text-lg leading-snug font-semibold [overflow-wrap:anywhere]">{u.status === "listo" ? <Link href={`/estudio/${courseId}/archivos/${u.id}`} className="rounded-sm hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-blue-500">{u.file_name}</Link> : u.file_name}</p>
                <p className={`text-[0.95rem] ${muted}`}>
                  {KIND_LABELS[u.kind]}, {u.pages ? `${u.pages} ${u.pages === 1 ? "página" : "páginas"}, ` : ""}{formatBytes(u.bytes)}
                </p>
                <p role="status" aria-live="polite" className={`text-[0.95rem] ${u.status === "listo" && !u.ocr_pages ? "sr-only" : ""}`}>
                  <span className={`font-semibold ${STATUS_TONE[u.status] ?? ""}`}>{STATUS_LABELS[u.status]}</span>
                  {(u.status === "error" || u.status === "cuarentena" || u.status === "bloqueado") && `: ${errorMessage(u.error_code)}`}
                  {reading && <span className={`block ${reading.busy ? "" : "text-amber-800 dark:text-amber-300"}`}>{reading.text}</span>}
                </p>
                {reading?.askAi && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
                    <button type="button" disabled={asking !== null} onClick={() => void readWithAi(u)} className={btnSecondary}>
                      {asking === u.id ? "Pidiendo…" : "Leer con IA"}<span className="sr-only"> {u.file_name}</span>
                    </button>
                    <span className={`text-[0.95rem] ${muted}`}>Gasta {aiCalls(u.ocr_pages ?? 0)} de tu cuota de IA.</span>
                  </div>
                )}
                {slow.includes(u.id) && <p className="text-[0.95rem] text-amber-800 dark:text-amber-300">Está tardando más de lo normal. No hace falta subirlo otra vez: queda guardado.</p>}
                <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
                  {u.status === "listo" && (
                    <>
                      <Link href={`/estudio/${courseId}/archivos/${u.id}`} className={linkBtn}>
                        Leer y subrayar<span className="sr-only"> {u.file_name}</span>
                      </Link>
                      <button type="button" onClick={() => void download(u)} className={linkBtn}>
                        Descargar<span className="sr-only"> {u.file_name}</span>
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => setDelUpload(u)} className={`${linkBtn} text-red-700! decoration-red-700/35! dark:text-red-300!`}>
                    Borrar<span className="sr-only"> {u.file_name}</span>
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
        {ready && (
          <Link href={`/estudio/${courseId}/flashcards`} className={`${btnPrimary} w-full sm:w-auto sm:self-start`}>Seguir con las flashcards</Link>
        )}
        {any && storage && (
          <div>
            <label htmlFor="cuota" className={`text-[0.95rem] ${muted}`}>
              {formatBytes(storage.used_bytes)} de {formatBytes(storage.quota_bytes)} usados
            </label>
            <progress id="cuota" max={storage.quota_bytes} value={storage.used_bytes} className="mt-1.5 block w-full" aria-label={`Espacio usado: ${pct}%`} />
          </div>
        )}
      </section>

      {ready && (
        <section aria-labelledby="buscar" className="flex flex-col gap-4 pt-6">
          <h2 id="buscar" className="text-xl font-bold">Buscar en tu material</h2>
          <SearchPanel courseId={courseId} />
        </section>
      )}

      <button type="button" onClick={() => setDelCourse(true)} className={`${linkBtn} mt-6 self-start py-2 text-red-700! decoration-red-700/35! dark:text-red-300!`}>
        Borrar esta materia
      </button>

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
          <p>Se borrará la materia «{course?.name}» con todos sus archivos, tus subrayados, notas, láminas y mapas, y sus citas. No se puede deshacer.</p>
        ) : (
          <p>Se borrará el archivo con tus subrayados y notas, su texto, sus citas y las láminas que sacaste de él. No se puede deshacer.</p>
        )}
      </ConfirmDialog>
    </>
  );
}
