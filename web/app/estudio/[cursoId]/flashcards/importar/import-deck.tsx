"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { btnPrimary, btnSecondary, linkBtn, ProgressBar } from "@/components/study-ui";
import { card, field, muted, warning } from "@/components/styles";
import { postJson } from "@/lib/generation/client";
import { decodeText, parseTextDeck } from "@/lib/study/deck/csv";
import { cleanTags, MAX_IMPORT, type DeckReport } from "@/lib/study/deck/text";
import { batches } from "@/lib/study/deck/upload";

const MAX_FILE = 200 * 1024 * 1024;
const MAX_TEXT_FILE = 10 * 1024 * 1024;

async function readDeck(file: File): Promise<DeckReport> {
  const isAnki = /\.(apkg|colpkg)$/i.test(file.name);
  if (file.size > (isAnki ? MAX_FILE : MAX_TEXT_FILE)) throw new Error("El archivo es demasiado grande.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  // El lector de Anki solo se descarga cuando hace falta.
  if (isAnki) return (await import("@/lib/study/deck/apkg")).parseApkg(bytes);
  return parseTextDeck(decodeText(bytes), file.name);
}

/** Lee el mazo en el navegador (el archivo no se sube), lo muestra y guarda las tarjetas por lotes. */
export function ImportDeck({ courseId, topics }: { courseId: string; topics: { id: string; name: string }[] }) {
  const [report, setReport] = useState<DeckReport | null>(null);
  const [pasted, setPasted] = useState("");
  const [tag, setTag] = useState("");
  const [topic, setTopic] = useState("");
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; created: number } | null>(null);
  const [finished, setFinished] = useState<{ created: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = progress !== null && !finished && !error;

  async function read(source: () => Promise<DeckReport> | DeckReport, name: string) {
    setReading(true);
    setError(null);
    setReport(null);
    setProgress(null);
    setFinished(null);
    try {
      const r = await source();
      if (!r.cards.length) throw new Error("No encontramos tarjetas. Hace falta una columna para el anverso y otra para el reverso.");
      setReport(r);
      setTag(cleanTags([name.replace(/\.[a-z]+$/i, "")])[0] ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el archivo.");
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (!report) return;
    setError(null);
    let sent = 0;
    let created = 0;
    setProgress({ sent, created });
    try {
      for (const batch of batches(report.cards)) {
        const r = await postJson<{ created: number }>(`/api/courses/${courseId}/cards`, {
          origin: "importado",
          cards: batch.map((c) => ({ ...c, tags: cleanTags([tag, ...c.tags]), ...(topic ? { topic_id: topic } : {}) })),
        });
        sent += batch.length;
        created += r.created;
        setProgress({ sent, created });
      }
      setFinished({ created, skipped: sent - created });
    } catch (e) {
      setError(`${e instanceof Error ? e.message : "No se pudo guardar."} Se guardaron ${created}. Puedes reintentar: las repetidas se saltan.`);
    }
  }

  const deck = `/estudio/${courseId}/flashcards/mazo`;
  return (
    <section aria-labelledby="t" className="flex flex-col gap-4">
      <p><Link href={deck} className={linkBtn}>Volver a mis tarjetas</Link></p>
      <h2 id="t" className="text-2xl font-bold">Importar tarjetas</h2>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file && !reading && !saving) void read(() => readDeck(file), file.name);
        }}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500 has-disabled:cursor-not-allowed has-disabled:opacity-60 ${over ? "border-blue-500 bg-blue-50 dark:bg-blue-950" : "border-zinc-400 hover:border-blue-500 hover:bg-blue-50 dark:border-zinc-500 dark:hover:bg-zinc-800"}`}
      >
        <span className="text-blue-700 dark:text-blue-300"><Icon name="subir" size={30} /></span>
        <span className="text-lg font-bold">{report ? "Elige otro mazo" : "Elige tu mazo"}</span>
        <span id="mazo-ayuda" className={`text-[0.95rem] ${muted}`}><span className="hidden pointer-fine:inline">O arrástralo aquí. </span>Anki (.apkg), CSV, TSV o texto. Se lee en tu dispositivo, no se sube.</span>
        <input
          type="file"
          accept=".apkg,.colpkg,.csv,.tsv,.txt"
          aria-describedby="mazo-ayuda"
          disabled={reading || saving}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Vacío, para poder elegir el mismo archivo otra vez.
            e.target.value = "";
            if (file) void read(() => readDeck(file), file.name);
          }}
        />
      </label>
      <p className={`max-w-prose text-[0.95rem] ${muted}`}>Se importan textos, fórmulas, etiquetas y huecos. Las imágenes, los audios y tu calendario de Anki no: las tarjetas entran como nuevas. Importa solo material que puedas usar.</p>
      <details>
        <summary className="w-fit py-2 font-medium">O pega el texto</summary>
        <label className="mt-2 flex flex-col gap-1 text-sm font-medium">
          Una tarjeta por línea: anverso y reverso separados por tabulador, punto y coma o coma
          <textarea className={`${field} font-mono text-base font-normal`} rows={6} value={pasted} maxLength={1_000_000} onChange={(e) => setPasted(e.target.value)} />
        </label>
        <button type="button" className={`${btnSecondary} mt-2`} disabled={!pasted.trim() || reading || saving} onClick={() => void read(() => parseTextDeck(pasted), "")}>Revisar texto</button>
      </details>

      <p role="status" className={`empty:hidden ${muted}`}>{reading ? "Leyendo…" : ""}</p>
      <p role="alert" className="text-red-700 empty:hidden dark:text-red-400">{error}</p>

      {report && (
        <div className={`${card} flex flex-col gap-4 p-4 sm:p-5`}>
          <h3 className="text-lg font-bold">{report.cards.length} {report.cards.length === 1 ? "tarjeta encontrada" : "tarjetas encontradas"}</h3>
          {(report.skipped > 0 || report.truncated > 0 || report.media > 0 || report.limited) && (
            <ul className={warning}>
              {report.limited && <li>Se importan las primeras {MAX_IMPORT}; divide el mazo para traer el resto.</li>}
              {report.skipped > 0 && <li>{report.skipped === 1 ? "Se salta 1 vacía, repetida o sin texto." : `Se saltan ${report.skipped} vacías, repetidas o sin texto.`}</li>}
              {report.truncated > 0 && <li>{report.truncated === 1 ? "1 muy larga se recorta." : `${report.truncated} muy largas se recortan.`}</li>}
              {report.media > 0 && <li>{report.media === 1 ? "1 imagen o audio no se importa." : `${report.media} imágenes o audios no se importan.`}</li>}
            </ul>
          )}
          <ul aria-label="Primeras tarjetas" className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-700">
            {report.cards.slice(0, 5).map((c, i) => (
              <li key={i} className="py-2 font-serif">
                <p className="line-clamp-2 whitespace-pre-line break-words"><MathText text={c.front} /></p>
                <p className={`line-clamp-2 whitespace-pre-line break-words ${muted}`}><MathText text={c.back} /></p>
              </li>
            ))}
          </ul>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-medium">
              Etiqueta para todo el mazo
              <input className={`${field} font-normal`} value={tag} maxLength={40} disabled={saving} onChange={(e) => setTag(e.target.value)} />
            </label>
            {topics.length > 0 && (
              <label className="flex flex-col gap-1 font-medium">
                Tema
                <select className={`${field} font-normal`} value={topic} disabled={saving} onChange={(e) => setTopic(e.target.value)}>
                  <option value="">Sin tema</option>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            )}
          </div>
          {progress && !finished && <ProgressBar value={progress.sent} max={report.cards.length} label="Guardando tarjetas" />}
          {finished ? (
            <div role="status" className="flex flex-col gap-3">
              <p className="font-semibold">
                Listo: {finished.created} {finished.created === 1 ? "tarjeta nueva" : "tarjetas nuevas"}
                {finished.skipped > 0 && ` y ${finished.skipped} que ya tenías`}.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href={`/estudio/${courseId}/flashcards`} className={btnPrimary}>Repasar</Link>
                <Link href={deck} className={btnSecondary}>Ver mis tarjetas</Link>
              </div>
            </div>
          ) : (
            <button type="button" className={`${btnPrimary} self-start`} disabled={saving} onClick={() => void save()}>
              {saving ? "Guardando…" : error ? "Reintentar" : `Importar ${report.cards.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
