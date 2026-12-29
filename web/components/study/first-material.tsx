import Link from "next/link";
import type { ReactNode } from "react";
import { RefreshWhile } from "@/components/study/refresh-while";
import { btnPrimary, card, muted } from "@/components/styles";
import type { CourseStage } from "@/lib/study/course-stage";
import { courseStage } from "@/lib/study/course-stage-query";

export type Section = "plan" | "flashcards" | "ejercicios" | "tecnicas" | "simulacro" | "tutor" | "progreso" | "perfil";

const Cite = () => <p className="text-sm">Fuente: <mark>Apuntes de Biología, página 12</mark></p>;

/** Muestra de una ficha: se ve qué se va a obtener antes de subir nada. */
function CardSample() {
  return (
    <>
      <p className="font-serif text-lg leading-snug font-semibold">¿Qué produce la mitocondria?</p>
      <div className="flex flex-col gap-2 border-t border-franja/50 pt-3">
        <p className="font-serif">ATP, la energía que usa la célula.</p>
        <Cite />
      </div>
    </>
  );
}

function QuestionSample() {
  return (
    <>
      <p className="font-serif text-lg leading-snug font-semibold">¿Dónde ocurre el ciclo de Krebs?</p>
      <ul className="flex flex-col gap-1.5 font-serif">
        {["Citoplasma", "Matriz mitocondrial", "Núcleo"].map((o, i) => (
          <li key={o} className={`flex gap-3 rounded-lg border px-3 py-1.5 ${i === 1 ? "border-blue-600 bg-blue-100 dark:border-blue-400 dark:bg-blue-900" : "border-zinc-300 dark:border-zinc-600"}`}>
            <span className="font-sans font-bold">{"ABC"[i]}</span>{o}{i === 1 && <span className="sr-only"> (correcta)</span>}
          </li>
        ))}
      </ul>
      <Cite />
    </>
  );
}

function TutorSample() {
  return (
    <>
      <p className="self-end rounded-xl rounded-br-sm bg-blue-100 px-3 py-2 dark:bg-blue-900">¿Por qué el ciclo de Krebs necesita oxígeno?</p>
      <p className="font-serif">No lo usa directamente, pero sin él no se regenera el NAD⁺ y el ciclo se detiene.</p>
      <Cite />
    </>
  );
}

const SECTIONS: Record<Section, { title: string; text: string; sample?: () => ReactNode }> = {
  plan: { title: "Tu plan sale de tu material", text: "Reconocemos la materia y elegimos cómo te conviene estudiarla: casos clínicos en medicina, problemas por pasos en matemática. Si nos equivocamos, la corriges." },
  flashcards: { title: "Tarjetas hechas con tus apuntes", text: "Cada una cita la página de donde sale y vuelve justo antes de que la olvides.", sample: CardSample },
  ejercicios: { title: "Ejercicios de lo que entra en tu curso", text: "Respondes, ves la solución y la página de donde sale. Lo que falles queda en tu cuaderno de errores.", sample: QuestionSample },
  tecnicas: { title: "Otras formas de practicar lo mismo", text: "Recuerdo libre, sesiones mixtas, casos por etapas, repaso por audio. Te proponemos la que mejor va con tu materia." },
  simulacro: { title: "Un examen de práctica, con tiempo y nota", text: "Si subes un examen pasado, el simulacro imita su formato. Al terminar ves en qué temas fallaste.", sample: QuestionSample },
  tutor: { title: "Un tutor que leyó lo mismo que tú", text: "Responde solo con lo que subas a este curso y te dice en qué página está.", sample: TutorSample },
  progreso: { title: "Aquí verás cuánto dominas de cada tema", text: "Se llena solo con tus repasos y simulacros, y te dice qué te conviene hacer después." },
  perfil: { title: "Aquí verás qué se te olvida y por qué fallas", text: "Sale de tus respuestas, sin usar IA. Con eso ajustamos tus fechas de repaso y las técnicas que te proponemos." },
};

/** Curso sin material: qué hace esta sección, una muestra y el único paso que falta. */
export function FirstMaterial({ section, courseId, stage }: { section: Section; courseId: string; stage: Exclude<CourseStage, "listo"> }) {
  const { title, text, sample: Sample } = SECTIONS[section];
  const href = `/estudio/${courseId}/material`;
  return (
    <section aria-labelledby="falta" className={`${card} grid gap-7 p-5 sm:p-8 ${Sample ? "md:grid-cols-[minmax(0,1fr)_17rem] md:gap-10" : ""}`}>
      <div className="flex flex-col items-start gap-3">
        <h3 id="falta" className="text-2xl font-extrabold">{title}</h3>
        <p className="max-w-prose text-lg">{text}</p>
        {stage === "leyendo" ? (
          <div role="status" className="mt-2 flex flex-col gap-1">
            <p className="font-bold">Estamos leyendo tu material.</p>
            <p className={muted}>Suele tardar unos minutos. Esta página se actualiza sola.</p>
            <RefreshWhile />
          </div>
        ) : (
          <>
            {stage === "fallido" && <p className="mt-1 text-amber-800 dark:text-amber-300">No pudimos usar el archivo que subiste. En Material verás el motivo.</p>}
            <Link href={href} className={`${btnPrimary} mt-2 w-full sm:w-auto`}>{stage === "fallido" ? "Ver mi material" : "Subir material"}</Link>
            {stage === "vacio" && <p className={`text-[0.95rem] ${muted}`}>PDF, Word, diapositivas o fotos de tus apuntes.</p>}
          </>
        )}
      </div>
      {Sample && (
        <figure className="flex flex-col gap-2 md:self-center">
          <figcaption className={`text-sm ${muted}`}>Ejemplo</figcaption>
          <div className="flex flex-col gap-3 rounded-md border border-t-2 border-zinc-200 border-t-franja bg-background p-4 dark:border-zinc-700 dark:border-t-franja"><Sample /></div>
        </figure>
      )}
    </section>
  );
}

/** Secciones que sirven con tarjetas propias o importadas; las demás necesitan material del que generar. */
const WITH_CARDS: readonly Section[] = ["tecnicas", "progreso", "perfil"];

/** Envuelve una sección: hasta que haya con qué estudiar, explica qué falta en vez de ofrecer botones que fallan. */
export async function NeedsMaterial({ section, courseId, children }: { section: Section; courseId: string; children: ReactNode }) {
  const { stage, cards } = await courseStage(courseId);
  return stage === "listo" || (cards && WITH_CARDS.includes(section)) ? children : <FirstMaterial section={section} courseId={courseId} stage={stage} />;
}
