import { LogoMark } from "@/components/brand";
import { signupsClosed } from "@/lib/auth/signups";

const STEPS = [
  { title: "Sube tu material", text: "Apuntes, libros, sílabos y exámenes pasados." },
  { title: "Elegimos cómo estudiar", text: "La IA detecta tu materia y escoge la metodología que mejor funciona para ella." },
  { title: "Estudia con fuentes", text: "Flashcards, simulacros y ejercicios que citan la página de donde salen." },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-6 py-16">
      <div className="animate-fade-up flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <LogoMark size={44} />
          <h1 className="text-aurora text-4xl font-semibold tracking-tight sm:text-5xl">Estudiora</h1>
        </div>
        <p className="text-xl font-medium">Tu estudio, con la luz de una aurora.</p>
        <p className="text-lg text-zinc-700 dark:text-zinc-300">
          Sube tus notas, libros, sílabos y exámenes pasados. Estudiora elige la metodología que mejor encaja con tu materia y te prepara flashcards, simulacros y ejercicios basados en tu propio material, citando la página de donde sale cada pregunta.
        </p>
        <nav aria-label="Cuenta" className="flex flex-wrap gap-3">
          {!signupsClosed() && (
            <a href="/registro" className="rounded-lg bg-blue-700 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.98] dark:bg-blue-600 dark:hover:bg-blue-500">
              Crear cuenta
            </a>
          )}
          <a href="/entrar" className="rounded-lg border border-zinc-300 px-5 py-2.5 font-medium transition hover:border-blue-400 hover:bg-blue-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Entrar
          </a>
        </nav>
      </div>
      <ol className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="rounded-xl border border-zinc-200 bg-white/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
            <span className="text-aurora text-sm font-semibold">0{i + 1}</span>
            <h2 className="mt-1 font-semibold">{s.title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{s.text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
