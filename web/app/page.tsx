import { Aurora } from "@/components/aurora";
import { Wordmark } from "@/components/brand";
import { DemoCard } from "@/components/home/demo-card";
import { btnPrimary } from "@/components/styles";
import { signupsClosed } from "@/lib/auth/signups";

const METHODS = [
  { subject: "Medicina", method: "Repaso espaciado y casos clínicos", color: "#b8405a" },
  { subject: "Matemática", method: "Ejemplos resueltos y problemas mezclados", color: "#2f62b5" },
  { subject: "Derecho", method: "Preguntas de por qué y análisis de casos", color: "#75508f" },
  { subject: "Idiomas", method: "Vocabulario en contexto y frases con huecos", color: "#d08a1d" },
];

export default function Home() {
  // Con el registro cerrado, la acción principal es entrar.
  const cta = signupsClosed() ? { href: "/entrar", label: "Entrar" } : { href: "/registro", label: "Crear cuenta" };
  return (
    <>
      <header className="relative isolate overflow-hidden bg-linear-to-b from-noche to-noche-alta text-white">
        <Aurora id="cielo-portada" values={[0.3, 0.55, 0.42, 0.8, 0.62, 1, 0.74, 0.9, 0.5]} className="absolute inset-x-0 bottom-0 -z-10 h-56 w-full sm:h-80" />
        <div className="mx-auto flex max-w-5xl flex-col px-5 pt-5 pb-60 sm:px-6 sm:pb-80">
          <div className="flex items-center justify-between">
            <Wordmark href="/" />
            <a href="/entrar" className="rounded-lg px-3 py-2.5 font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white">Entrar</a>
          </div>
          <h1 className="mt-14 max-w-3xl text-[2.6rem] leading-[1.03] font-extrabold tracking-[-0.03em] sm:mt-20 sm:text-7xl">Convierte tus apuntes en lo que toca estudiar hoy</h1>
          <p className="mt-6 max-w-xl text-lg text-[#d3e5ea] sm:text-xl sm:leading-relaxed">
            Sube notas, libros, sílabos y exámenes pasados. Estudiora elige cómo conviene estudiar tu materia y te prepara flashcards, simulacros y ejercicios.
          </p>
          <a href={cta.href} className="mt-8 flex min-h-13 items-center justify-center rounded-[0.625rem] bg-boreal px-8 text-lg font-bold text-zinc-950 transition-colors hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:self-start">
            {cta.label}
          </a>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-20 px-5 py-16 sm:px-6 sm:py-24">
        <section aria-labelledby="fuentes" className="flex flex-col gap-10">
          <div className="max-w-2xl">
            <h2 id="fuentes" className="text-3xl font-extrabold sm:text-4xl">Cada respuesta te dice de qué página salió</h2>
            <p className="mt-3 text-lg text-zinc-700 dark:text-zinc-300">Si dudas, vuelves a tu propio material y lo compruebas.</p>
          </div>
          <DemoCard />
        </section>
        <section aria-labelledby="metodos" className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
          <div>
            <h2 id="metodos" className="text-3xl font-extrabold sm:text-4xl">No todo se estudia igual</h2>
            <p className="mt-3 text-lg text-zinc-700 dark:text-zinc-300">La IA reconoce la materia y escoge el método que mejor funciona para ella. Tú puedes corregirla.</p>
          </div>
          <dl className="flex flex-col">
            {METHODS.map((m) => (
              <div key={m.subject} className="grid grid-cols-[1.25rem_1fr] items-baseline gap-x-4 border-b border-zinc-300 py-4 first:pt-0 last:border-0 sm:grid-cols-[1.25rem_9rem_1fr] dark:border-zinc-700">
                <span aria-hidden="true" className="h-6 w-5 self-start rounded-[2px_4px_4px_2px]" style={{ background: m.color }} />
                <dt className="text-lg font-bold">{m.subject}</dt>
                <dd className="col-start-2 text-zinc-700 sm:col-start-3 dark:text-zinc-300">{m.method}</dd>
              </div>
            ))}
          </dl>
        </section>
        <a href={cta.href} className={`${btnPrimary} min-h-13 px-8 text-lg sm:self-start`}>{cta.label}</a>
      </main>
    </>
  );
}
