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
        {days !== null && <span className="font-bold text-foreground">{examLabel(days)}</span>}
        <button type="button" className={`${linkBtn} py-1`} onClick={() => setEditing(true)}>
          {days !== null ? "Cambiar fecha" : "Añadir fecha de examen"}
        </button>
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2"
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
