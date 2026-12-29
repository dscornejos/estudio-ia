"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/components/material/api";
import { btnPrimary, btnSecondary, field, linkBtn } from "@/components/study-ui";
import { examLabel } from "@/lib/study/suggestions";

/** Fecha del examen del curso: cuenta regresiva y base de las sugerencias. */
export function ExamDate({ courseId, date, days }: { courseId: string; date: string | null; days: number | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(value: string | null) {
    setSaving(true);
    setError("");
    try {
      await api(`/api/courses/${courseId}`, { method: "PATCH", body: JSON.stringify({ exam_date: value }) });
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos guardar la fecha.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <p className="flex flex-wrap items-center gap-x-3">
        {days !== null && <span className="hidden font-bold text-foreground lg:inline">{examLabel(days)}</span>}
        <button type="button" className={`${linkBtn} py-2 text-left lg:py-1`} onClick={() => setEditing(true)}>
          {/* En el celular la cuenta regresiva es el propio botón. */}
          {days !== null ? <><span className="font-bold lg:hidden">{days > 1 ? `Examen en ${days} días` : examLabel(days)}<span className="sr-only">, cambiar fecha</span></span><span className="hidden lg:inline">Cambiar fecha</span></> : <><span className="lg:hidden">Fecha de examen</span><span className="hidden lg:inline">Añadir fecha de examen</span></>}
        </button>
      </p>
    );
  }
  return (
    <form
      className="flex basis-full flex-wrap items-end gap-2"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        void save(String(new FormData(e.currentTarget).get("exam_date") ?? "") || null);
      }}
    >
      <label className="flex w-full flex-col gap-1.5 font-semibold text-foreground">
        Fecha del examen
        <input type="date" name="exam_date" defaultValue={date ?? ""} required className={`${field} font-normal`} />
      </label>
      <button type="submit" className={btnPrimary} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
      {date && <button type="button" className={btnSecondary} disabled={saving} onClick={() => void save(null)}>Quitar</button>}
      <button type="button" className={btnSecondary} disabled={saving} onClick={() => setEditing(false)}>Cancelar</button>
      {error && <p role="alert" className="basis-full text-sm text-red-800 dark:text-red-300">{error}</p>}
    </form>
  );
}
