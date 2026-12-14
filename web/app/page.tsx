export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Estudio IA</h1>
      <p className="text-lg text-zinc-700 dark:text-zinc-300">
        Sube tus notas, libros, sílabos y exámenes pasados. La app elige la metodología de estudio
        que mejor encaja con tu materia y te prepara flashcards, simulacros y ejercicios basados en
        tu propio material, citando la página de donde sale cada pregunta.
      </p>
      <nav aria-label="Cuenta" className="flex gap-4">
        <a href="/registro" className="rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800">
          Crear cuenta
        </a>
        <a href="/entrar" className="rounded-md border border-zinc-400 px-4 py-2 font-medium">
          Entrar
        </a>
      </nav>
      <section
        aria-labelledby="estado-vacio"
        className="rounded-lg border border-dashed border-zinc-300 p-6 dark:border-zinc-700"
      >
        <h2 id="estado-vacio" className="font-medium">
          Aún no tienes cursos
        </h2>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Muy pronto podrás crear un curso y subir tu primer material.
        </p>
      </section>
    </main>
  );
}
