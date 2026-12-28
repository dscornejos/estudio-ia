"use client";

import Link from "next/link";
import { useState } from "react";
import { MathText } from "@/components/math-text";
import { btnSecondary, card as cardBox, linkBtn, muted, warning } from "@/components/study-ui";
import { apiJson } from "@/lib/generation/client";
import type { ApiTutorMessage, ApiTutorReply } from "@/lib/tutor/client";
import type { GapKind } from "@/lib/tutor/types";

const GAP_LABEL: Record<GapKind, string> = { incorrecto: "Por corregir", falta: "Te faltó", impreciso: "Por precisar" };
/** Cita: resaltada como en el resto de la app, y enlazada a su página. */
const cite = "rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500";

function pageHref(courseId: string, uploadId: string, page: number) {
  return `/estudio/${courseId}/archivos/${uploadId}?page=${page}`;
}

/** Citas de un párrafo: archivo y página enlazados, con la frase literal. */
function Cites({ cites, reply, courseId, hideQuote }: { cites: number[]; reply: ApiTutorReply; courseId: string; hideQuote: boolean }) {
  if (cites.length === 0) {
    return <p className="text-sm text-amber-800 dark:text-amber-300">Sin cita comprobada: contrástalo con tu material antes de fiarte.</p>;
  }
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {cites.map((i) => {
        const c = reply.citations[i];
        if (!c || "deleted" in c) return <li key={i}>El archivo de origen se borró</li>;
        return (
          <li key={i}>
            <Link href={pageHref(courseId, c.upload_id, c.page)} className={cite}><mark>{c.file_name || "Material"}, página {c.page}</mark></Link>
            {hideQuote ? (
              // En modo guiado la frase puede contener la respuesta.
              <details className="mt-1">
                <summary className="cursor-pointer py-1">Ver la frase citada (puede revelar la respuesta)</summary>
                <q className="font-serif text-base italic">{c.quote}</q>
              </details>
            ) : (
              <q className="mt-1.5 block font-serif text-base italic">{c.quote}</q>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SaveCard({ message, reply }: { message: ApiTutorMessage; reply: ApiTutorReply }) {
  const [state, setState] = useState<"idle" | "saving" | "saved">(message.card_saved ? "saved" : "idle");
  const [error, setError] = useState("");
  const c = reply.card;
  const cite = c && reply.citations[c.cite];
  if (!c || (state !== "saved" && (!cite || "deleted" in cite))) return null;
  async function save() {
    setState("saving");
    setError("");
    try {
      await apiJson(`/api/tutor/messages/${message.id}/card`, { method: "POST" });
      setState("saved");
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "No se pudo guardar la tarjeta.");
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-[0.625rem] border border-dashed border-zinc-400 p-4 dark:border-zinc-500">
      <p className={`text-sm ${muted}`}>Flashcard para recordarlo</p>
      <p className="font-serif text-lg font-semibold"><MathText text={c.front} /></p>
      <p className="font-serif text-lg"><MathText text={c.back} /></p>
      {state === "saved" ? (
        <p role="status" className="text-sm font-semibold text-blue-700 dark:text-blue-300">Guardada en tus flashcards. Saldrá en tu próximo repaso.</p>
      ) : (
        <button type="button" className={`${btnSecondary} self-start`} disabled={state === "saving"} onClick={() => void save()}>
          {state === "saving" ? "Guardando…" : "Guardar flashcard"}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-800 dark:text-red-300">{error}</p>}
    </div>
  );
}

export function Reply({ message, reply, courseId }: { message: ApiTutorMessage; reply: ApiTutorReply; courseId: string }) {
  if (reply.status === "no_esta" || reply.status === "sin_respaldo") {
    return (
      <div className={`${cardBox} flex flex-col gap-3 p-5 sm:p-6`}>
        <p className="text-lg font-bold">{reply.status === "no_esta" ? "Eso no está en tu material" : "No encontré en tu material una frase que respalde la respuesta"}</p>
        {reply.missing && <p><MathText text={reply.missing} /></p>}
        {reply.look_at.length > 0 && (
          <>
            <p className={`text-sm ${muted}`}>Lo más parecido que tienes:</p>
            <ul className="flex flex-col gap-1 text-sm">
              {reply.look_at.map((l) => (
                <li key={`${l.upload_id}-${l.page}`}><Link href={pageHref(courseId, l.upload_id, l.page)} className={linkBtn}>{l.file_name}, página {l.page}</Link></li>
              ))}
            </ul>
          </>
        )}
        <p className={`text-sm ${muted}`}>Prueba con las palabras que usa tu libro, o sube el material que lo explica.</p>
      </div>
    );
  }
  return (
    <div className={`${cardBox} flex flex-col gap-5 p-5 sm:p-6`}>
      {reply.blocks.map((b, i) => (
        <div key={i} className="flex flex-col gap-2">
          <p className="font-serif text-lg leading-relaxed whitespace-pre-line"><MathText text={b.text} /></p>
          <Cites cites={b.cites} reply={reply} courseId={courseId} hideQuote={message.mode === "guiar"} />
        </div>
      ))}
      {reply.no_gaps && <p className="text-lg font-bold">No encontré huecos en tu explicación.</p>}
      {reply.gaps.length > 0 && (
        <ul className="flex flex-col gap-3">
          {reply.gaps.map((g, i) => (
            <li key={i} className={`flex flex-col gap-1.5 rounded-[0.625rem] px-4 py-3 ${g.kind === "incorrecto" ? "bg-rose-100 dark:bg-rose-950" : "bg-amber-100 dark:bg-amber-950"}`}>
              <p className="font-bold">{GAP_LABEL[g.kind]}</p>
              <p className="font-serif text-lg leading-relaxed"><MathText text={g.text} /></p>
              <Cites cites={g.cites} reply={reply} courseId={courseId} hideQuote={false} />
            </li>
          ))}
        </ul>
      )}
      {reply.status === "parcial" && <p className={warning}><span className="font-bold">No está en tu material:</span> <MathText text={reply.missing || "una parte de lo que preguntas."} /></p>}
      {reply.question && (
        <p className="rounded-[0.625rem] bg-blue-100 px-4 py-3 text-lg dark:bg-blue-900"><span className="font-bold">Te toca:</span> <MathText text={reply.question} /></p>
      )}
      <SaveCard message={message} reply={reply} />
    </div>
  );
}
