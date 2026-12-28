"use client";

import Link from "next/link";
import { useState } from "react";
import { MathText } from "@/components/math-text";
import { btnSecondary, card as cardBox } from "@/components/study-ui";
import { apiJson } from "@/lib/generation/client";
import type { ApiTutorMessage, ApiTutorReply } from "@/lib/tutor/client";
import type { GapKind } from "@/lib/tutor/types";

const GAP_LABEL: Record<GapKind, string> = { incorrecto: "Por corregir", falta: "Te faltó", impreciso: "Por precisar" };
const link = "font-medium underline underline-offset-2";

function pageHref(courseId: string, uploadId: string, page: number) {
  return `/estudio/${courseId}/archivos/${uploadId}?page=${page}`;
}

/** Citas de un párrafo: archivo y página enlazados, con la frase literal. */
function Cites({ cites, reply, courseId, hideQuote }: { cites: number[]; reply: ApiTutorReply; courseId: string; hideQuote: boolean }) {
  if (cites.length === 0) {
    return <p className="text-sm text-amber-800 dark:text-amber-300">Sin cita comprobada: contrástalo con tu material antes de fiarte.</p>;
  }
  return (
    <ul className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
      {cites.map((i) => {
        const c = reply.citations[i];
        if (!c || "deleted" in c) return <li key={i}>El archivo de origen se borró</li>;
        return (
          <li key={i}>
            <Link href={pageHref(courseId, c.upload_id, c.page)} className={link}>{c.file_name || "Material"}, página {c.page}</Link>
            {hideQuote ? (
              // En modo guiado la frase puede contener la respuesta.
              <details className="mt-1">
                <summary className="cursor-pointer py-1">Ver la frase citada (puede revelar la respuesta)</summary>
                <q className="italic">{c.quote}</q>
              </details>
            ) : (
              <q className="ml-2 italic">{c.quote}</q>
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
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Flashcard para recordarlo</p>
      <p className="font-medium"><MathText text={c.front} /></p>
      <p><MathText text={c.back} /></p>
      {state === "saved" ? (
        <p role="status" className="text-sm text-teal-800 dark:text-teal-300">Guardada en tus flashcards. Saldrá en tu próximo repaso.</p>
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
      <div className={`${cardBox} flex flex-col gap-2 p-4`}>
        <p className="font-medium">{reply.status === "no_esta" ? "Eso no está en tu material" : "No encontré en tu material una frase que respalde la respuesta"}</p>
        {reply.missing && <p><MathText text={reply.missing} /></p>}
        {reply.look_at.length > 0 && (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Lo más parecido que tienes:</p>
            <ul className="flex flex-col gap-1 text-sm">
              {reply.look_at.map((l) => (
                <li key={`${l.upload_id}-${l.page}`}><Link href={pageHref(courseId, l.upload_id, l.page)} className={link}>{l.file_name}, página {l.page}</Link></li>
              ))}
            </ul>
          </>
        )}
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Prueba con las palabras que usa tu libro, o sube el material que lo explica.</p>
      </div>
    );
  }
  return (
    <div className={`${cardBox} flex flex-col gap-4 p-4`}>
      {reply.blocks.map((b, i) => (
        <div key={i} className="flex flex-col gap-1">
          <p className="whitespace-pre-line leading-relaxed"><MathText text={b.text} /></p>
          <Cites cites={b.cites} reply={reply} courseId={courseId} hideQuote={message.mode === "guiar"} />
        </div>
      ))}
      {reply.no_gaps && <p className="font-medium">No encontré huecos en tu explicación.</p>}
      {reply.gaps.length > 0 && (
        <ul className="flex flex-col gap-3">
          {reply.gaps.map((g, i) => (
            <li key={i} className={`flex flex-col gap-1 border-l-4 pl-3 ${g.kind === "incorrecto" ? "border-rose-500" : "border-amber-500"}`}>
              <p className="font-semibold">{GAP_LABEL[g.kind]}</p>
              <p className="leading-relaxed"><MathText text={g.text} /></p>
              <Cites cites={g.cites} reply={reply} courseId={courseId} hideQuote={false} />
            </li>
          ))}
        </ul>
      )}
      {reply.status === "parcial" && <p className="rounded-md border border-amber-700 p-3"><span className="font-medium">No está en tu material:</span> <MathText text={reply.missing || "una parte de lo que preguntas."} /></p>}
      {reply.question && (
        <p className="rounded-lg bg-blue-50 p-3 dark:bg-blue-950/60"><span className="font-semibold">Te toca:</span> <MathText text={reply.question} /></p>
      )}
      <SaveCard message={message} reply={reply} />
    </div>
  );
}
