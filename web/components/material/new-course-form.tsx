"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, Notice, Submit } from "@/components/form";
import { card } from "@/components/styles";
import { api, type Course } from "@/components/material/api";

/** Crear un curso y entrar a su material para subir lo primero. */
export function NewCourseForm() {
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "");
    setFieldError(undefined);
    setFormError(null);
    const trimmed = name.trim();
    const examDate = String(new FormData(e.currentTarget).get("exam_date") ?? "") || undefined;
    if (trimmed.length < 1 || trimmed.length > 120) {
      setFieldError("Escribe un nombre de entre 1 y 120 caracteres.");
      return;
    }
    setPending(true);
    try {
      const r = await api<{ course: Course }>("/api/courses", { method: "POST", body: JSON.stringify({ name: trimmed, exam_date: examDate }) });
      router.push(`/estudio/${r.course.id}/material`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No pudimos crear el curso.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby="nuevo" className={`${card} flex max-w-xl flex-col items-start gap-4 p-5 *:w-full sm:p-7`}>
      <h2 id="nuevo" className="text-xl font-bold">Crear un curso</h2>
      <Field label="Nombre del curso" name="name" error={fieldError} hint="Por ejemplo: Farmacología I" />
      <Field label="Fecha del examen (opcional)" name="exam_date" type="date" hint="Con ella te decimos qué estudiar cada día. Puedes ponerla después." />
      {formError && <Notice>{formError}</Notice>}
      <Submit pending={pending}>Crear curso</Submit>
    </form>
  );
}
