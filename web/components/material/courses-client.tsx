"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Notice, Submit } from "@/components/form";
import { api, ApiError, type Course } from "@/components/material/api";

export function CoursesClient() {
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await api<{ courses: Course[] }>("/api/courses");
      setCourses(r.courses);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "No pudimos cargar tus materias.");
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFieldError(undefined);
    setFormError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 120) {
      setFieldError("Escribe un nombre de entre 1 y 120 caracteres.");
      return;
    }
    setPending(true);
    try {
      const r = await api<{ course: Course }>("/api/courses", { method: "POST", body: JSON.stringify({ name: trimmed }) });
      setCourses((c) => [r.course, ...(c ?? [])]);
      setName("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No pudimos crear la materia.";
      if (err instanceof ApiError && err.status === 422) setFieldError(msg);
      else setFormError(msg);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <section aria-labelledby="nueva" className="flex flex-col gap-3">
        <h2 id="nueva" className="text-lg font-medium">Crear una materia</h2>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
          {formError && <Notice>{formError}</Notice>}
          <div className="flex flex-col gap-1">
            <label htmlFor="name" className="font-medium">Nombre de la materia</label>
            <input
              id="name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? "name-error" : undefined}
              placeholder="Ej.: Farmacología II"
              className="rounded-md border border-zinc-400 bg-transparent px-3 py-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 aria-[invalid=true]:border-red-700"
            />
            <p id="name-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{fieldError}</p>
          </div>
          <div>
            <Submit pending={pending}>Crear materia</Submit>
          </div>
        </form>
      </section>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-lg font-medium">Tus materias</h2>
        {loadError ? (
          <div className="flex flex-col items-start gap-2">
            <Notice>{loadError}</Notice>
            <button type="button" onClick={() => void load()} className="underline">Reintentar</button>
          </div>
        ) : courses === null ? (
          <p role="status">Cargando tus materias…</p>
        ) : courses.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-400 p-6 text-center">
            <p className="font-medium">Aún no tienes materias</p>
            <p className="text-zinc-600 dark:text-zinc-400">Crea la primera con el formulario de arriba y sube tus apuntes, tu libro, el sílabo o un examen pasado.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {courses.map((c) => (
              <li key={c.id}>
                <a
                  href={`/estudio/${c.id}/material`}
                  className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-zinc-300 p-4 hover:bg-zinc-100 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    Creada el {new Date(c.created_at).toLocaleDateString("es")}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
