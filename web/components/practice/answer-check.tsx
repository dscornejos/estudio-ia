"use client";

import { useState } from "react";
import { btnPrimary, btnSecondary, linkBtn, muted } from "@/components/study-ui";
import { checkAnswer, type Verdict, type Why } from "@/lib/math/answer";
import { reviewWork, type WorkReview } from "@/lib/math/work";
import { MathField, MathLine } from "./math-field";

const ALMOST: Partial<Record<Why, string>> = {
  redondeo: "Estás muy cerca. Usa más decimales, o una fracción, y revisa los valores que redondeaste.",
  falta_unidad: "El número está bien. Falta la unidad.",
  constante: "Bien integrado. Falta la constante de integración.",
  faltan: "Eso es parte de la respuesta. Falta algo más.",
  igualdad: "La respuesta es una ecuación. Escríbela completa, con el signo =.",
};
const WRONG: Partial<Record<Why, string>> = {
  signo: "No coincide, pero solo por el signo. Revisa dónde cambió.",
  inverso: "No coincide: te salió al revés, el numerador en el denominador.",
  decimal: "No coincide: las cifras son esas, pero la coma está en otro sitio. Revisa la conversión de unidades.",
  unidad: "No coincide: esa unidad mide otra cosa.",
  letras: "No coincide: usas letras que la respuesta no tiene.",
  faltan: "No coincide: faltan valores.",
  sobran: "No coincide: diste más valores de los que hay.",
};
const UNREADABLE = "No entendimos lo que escribiste. Prueba con algo como 3/4, 2x^2 + 1 o 9.8 m/s^2.";

/** Mensaje de una comprobación que no salió bien. */
function verdictText(v: Verdict): string {
  if (v.status === "ilegible") return UNREADABLE;
  return (v.why && (v.status === "casi" ? ALMOST : WRONG)[v.why]) || "No coincide. Revisa tus pasos antes de mirar la solución.";
}

function workText(r: WorkReview): string {
  if (r.issue) {
    const { line, from, why } = r.issue;
    const n = line + 1;
    if (why === "pierde") return `En la línea ${n} se pierde una solución que sí estaba en la ${from + 1}. Suele pasar al dividir entre la incógnita.`;
    if (why === "soluciones") return `La ecuación de la línea ${n} no tiene las mismas soluciones que la de la línea ${from + 1}. Revisa signos y lo que pasaste al otro lado.`;
    if (why === "no_cumple") return `Lo de la línea ${n} no cumple la ecuación de la línea ${from + 1}.`;
    return line === from ? `En la línea ${n}, los dos lados de un signo = no valen lo mismo.` : `La línea ${n} no equivale a la ${from + 1}. Si solo simplificabas, revísala; si derivaste, integraste o empezaste otra cuenta, no hagas caso.`;
  }
  if (r.checked === 0) return "No pudimos comparar tus líneas. Escribe un paso por línea, solo con números y símbolos.";
  const skipped = r.skipped.length === 0 ? "" : ` No pudimos comparar ${r.skipped.length === 1 ? "la línea" : "las líneas"} ${r.skipped.map((n) => n + 1).join(", ")}.`;
  return `${r.checked === 1 ? "El paso que comparamos cuadra" : `Los ${r.checked} pasos que comparamos cuadran`}.${skipped} Eso no asegura que el planteo sea el correcto.`;
}

type Props = {
  /** Respuesta del ejercicio. Solo se usa para comparar; no se muestra. */
  expected: string;
  /** Para lectores de pantalla: "el ejercicio 3". */
  about: string;
  value: string;
  onChange: (v: string) => void;
  work: string;
  onWork: (v: string) => void;
  /** Coincide. tries: cuántas veces no coincidió antes. */
  onRight: (tries: number) => void;
};

/** Escribir el resultado y comprobarlo al momento, sin IA; y revisar el desarrollo línea por línea. */
export function AnswerCheck({ expected, about, value, onChange, work, onWork, onRight }: Props) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [tries, setTries] = useState(0);
  const [working, setWorking] = useState(false);
  const [review, setReview] = useState<WorkReview | null>(null);

  function check() {
    // Repetir sin cambiar nada no cuenta como otro intento.
    if (!value.trim() || verdict) return;
    const v = checkAnswer(expected, value);
    setVerdict(v);
    if (v.status === "bien") onRight(tries);
    else if (v.status === "mal") setTries(tries + 1);
  }

  return (
    <div className="flex flex-col gap-4">
      <MathField
        label="Tu resultado"
        value={value}
        placeholder="Ejemplo: 3/4"
        onChange={(v) => {
          onChange(v);
          setVerdict(null);
        }}
        onEnter={check}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnPrimary} disabled={!value.trim()} onClick={check}>Comprobar<span className="sr-only"> {about}</span></button>
        {!working && <button type="button" className={`${linkBtn} min-h-11`} onClick={() => setWorking(true)}>Escribir mi desarrollo</button>}
      </div>
      <p role="status" className={`empty:hidden ${verdict?.status === "mal" ? "font-semibold text-red-800 dark:text-red-300" : "font-semibold"}`}>{verdict && verdict.status !== "bien" ? verdictText(verdict) : ""}</p>
      {working && (
        <div className="flex flex-col gap-3 border-l-[3px] border-franja pl-4">
          <MathField
            label="Tu desarrollo, un paso por línea"
            value={work}
            rows={5}
            maxLength={2000}
            placeholder={"2x + 3 = 7\n2x = 4\nx = 2"}
            onChange={(v) => {
              onWork(v);
              setReview(null);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btnSecondary} disabled={!work.trim()} onClick={() => setReview(reviewWork(work))}>Revisar mis pasos</button>
            <span className={`text-sm ${muted}`}>No se guarda y no usa la IA.</span>
          </div>
          <div role="status" className="flex flex-col gap-1 empty:hidden">
            {review && <p className={review.issue ? "font-semibold text-amber-800 dark:text-amber-300" : "font-semibold"}>{workText(review)}</p>}
            {review?.issue && <p className="max-w-full overflow-x-auto font-serif text-lg">{review.issue.line + 1}. <MathLine text={work.split("\n")[review.issue.line]} /></p>}
          </div>
        </div>
      )}
    </div>
  );
}
