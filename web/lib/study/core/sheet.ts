/**
 * Ficha de un tema: apuntes Cornell, resumen, tabla comparativa y línea de tiempo, en una sola llamada.
 * Cada dato cita una frase que existe en el material; lo que no se puede comprobar se descarta.
 */
import { z } from "zod";
import { LlmError, type LlmClient } from "@/lib/llm/types";
import { repairLatex } from "./latex";
import type { Domain } from "./methodology";
import { docAliases, renderPages } from "./pages";
import { assertHasText, contextBlock, dataField, GUARD, type StudyPlan } from "./pipeline";
import { questionPool, selectPages } from "./select";
import type { SourcePage } from "./types";
import { MAX_COPIED_WORDS, MAX_QUOTE_CHARS, MIN_QUOTE_WORDS, normalize, SourceIndex } from "./verify";

const MAX_CHARS = 40_000;
/** Con menos espacio libre que esto no vale la pena añadir páginas a las que ya se citan. */
const MIN_FILL_CHARS = 4_000;
const MAX_CORNELL = 10;
/** Con menos apuntes comprobados no hay ficha. */
export const MIN_CORNELL = 3;
const MAX_COLUMNS = 4;
const MAX_ROWS = 7;
const MIN_ROWS = 2;
const MAX_EVENTS = 8;
const MIN_EVENTS = 3;

export type SheetSource = { upload_id: string; page: number; quote: string };
export type SheetCell = { text: string; cite: number };
export type SheetBody = {
  cornell: { cue: string; note: string; cite: number }[];
  /** null si se apoyaba en algún apunte que no se pudo comprobar. */
  summary: { text: string; cites: number[] } | null;
  /** cells va en el orden de columns; null = el material no lo dice. */
  table: { title: string; columns: string[]; rows: { aspect: string; cells: (SheetCell | null)[] }[] } | null;
  /** En orden; vacío si el tema no tiene uno. */
  timeline: { when: string; what: string; cite: number }[];
};
/** cite y cites son posiciones en sources. */
export type TopicSheet = { body: SheetBody; sources: SheetSource[]; discarded: number };

const cited = {
  doc: { type: "string", description: "Atributo doc de la <pagina> citada" },
  page: { type: "integer", description: "Atributo n de la <pagina> citada" },
  quote: { type: "string", description: "Frase literal de esa página, 5 a 25 palabras" },
} as const;

const object = <P extends Record<string, unknown>>(properties: P) =>
  ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false }) as const;
const list = <I>(items: I) => ({ type: "array", items }) as const;
const str = (description: string) => ({ type: "string", description }) as const;

export const sheetJsonSchema = object({
  cornell: list(object({ cue: str("Pregunta para el margen"), note: str("Respuesta en 1 a 3 frases"), ...cited })),
  summary: object({
    text: str("Resumen de 2 a 4 frases, solo con lo que dicen los apuntes de cornell"),
    uses: { type: "array", items: { type: "integer" }, description: "Números de los apuntes de cornell en que se basa (el primero es 1)" },
  }),
  table: object({
    title: str("Qué se compara; vacío si no hay tabla"),
    columns: list({ type: "string" }),
    rows: list(object({ aspect: str("Rasgo que se compara"), cells: list(object({ text: str("Vacío si las páginas no lo dicen"), ...cited })) })),
  }),
  timeline: list(object({ when: str("Fecha, época, o número de etapa"), what: str("Qué ocurre, en una frase"), ...cited })),
});

const text = (max: number) => z.string().trim().min(1).max(max);
const cite = { doc: z.string().max(20), page: z.number().int().min(1), quote: z.string().max(2000) };
const looseList = z.array(z.unknown()).max(60).catch([]);

/** Solo la forma general: cada línea se valida aparte, para que una mala no tire toda la ficha. */
const sheetSchema = z.object({
  cornell: z.array(z.unknown()).max(60),
  summary: z.object({ text: text(1500), uses: z.array(z.number().int()).min(1).max(60) }).nullable().catch(null),
  table: z.object({ title: text(200), columns: z.array(text(80)).min(2).max(MAX_COLUMNS), rows: looseList }).nullable().catch(null),
  timeline: looseList,
});
const noteSchema = z.object({ cue: text(300), note: text(1200), ...cite });
const cellSchema = z.object({ text: text(400), ...cite });
const rowSchema = z.object({ aspect: text(120), cells: z.array(z.unknown()).max(MAX_COLUMNS) });
const eventSchema = z.object({ when: text(80), what: text(400), ...cite });

const MATH_GUIDE =
  "La tabla compara los métodos, teoremas o fórmulas del tema: cuándo usar cada uno, qué condiciones exige y qué error es típico. " +
  "Usa timeline solo si hay un procedimiento con pasos en orden fijo.";

const DOMAIN_GUIDE: Record<Domain, string> = {
  medicina_salud:
    "La tabla es de diagnóstico diferencial: las columnas son los cuadros (o fármacos) que se confunden y las filas, lo que los distingue: " +
    "presentación, hallazgo clave, prueba, tratamiento. Usa timeline para la secuencia de un mecanismo o la evolución de una enfermedad.",
  matematica: MATH_GUIDE,
  ciencias_exactas: MATH_GUIDE,
  programacion: "La tabla compara estructuras, instrucciones o enfoques: cuándo conviene cada uno, costo y error típico. Usa timeline solo para etapas de un proceso.",
  idiomas: "La tabla compara formas o usos que se confunden: cuándo se usa, estructura y ejemplo. Deja timeline vacío salvo que el tema sea histórico.",
  derecho_humanidades:
    "La línea de tiempo es lo más importante si hay hechos, normas o etapas con orden: ponlos con su fecha o época. La tabla compara " +
    "autores, corrientes, figuras jurídicas o periodos.",
  economia_negocios: "La tabla compara conceptos, indicadores o alternativas: qué mide, cuándo conviene y cómo se interpreta. Usa timeline para etapas de un proceso o hechos con fecha.",
  general: "La tabla compara los conceptos del tema que más se confunden. Usa timeline solo si hay hechos o etapas con un orden claro.",
};

const RULES =
  "Reglas:\n" +
  `- cornell: de 6 a ${MAX_CORNELL} apuntes que cubran lo esencial del tema, de lo básico a lo complejo. 'cue' es una pregunta que se pueda responder sin ver ` +
  "el apunte (por qué, cómo, en qué se diferencia); 'note' es la respuesta.\n" +
  "- table: de 2 a 4 columnas y de 3 a 6 filas; cada fila tiene una celda por columna, en el mismo orden. Celdas de pocas palabras. Si el tema no tiene " +
  "nada que comparar, deja title, columns y rows vacíos.\n" +
  "- timeline: de 4 a 8 sucesos o etapas, en orden. 'what' no menciona la fecha ni el número de etapa. Si no hay un orden claro en las páginas, déjalo vacío.\n" +
  "- Cada apunte, celda y suceso lleva 'doc' y 'page' (atributos de la etiqueta <pagina> de donde sale) y 'quote': una frase de 5 a 25 palabras copiada " +
  "literalmente de esa página que respalde justo ese dato. Si una celda no está en las páginas, deja 'text' y 'quote' vacíos; no la completes de memoria.\n" +
  "- No copies más de 50 palabras seguidas del material en ningún campo.\n" +
  "- Fórmulas siempre en LaTeX entre signos de dólar: $x^2$. Es JSON: escribe cada barra invertida doble (\\\\frac).\n";

export type SheetInput = {
  topic: string;
  /** Páginas que ya citan las tarjetas y preguntas del tema: van primero. */
  cited?: { sourceId: string; page: number }[];
};

/** Páginas del tema que caben en una llamada, en el orden del material. */
export function sheetPages(pages: SourcePage[], input: SheetInput): SourcePage[] {
  const pool = questionPool(pages);
  const keys = new Set((input.cited ?? []).map((c) => `${c.sourceId}#${c.page}`));
  const chosen = new Set<SourcePage>();
  let used = 0;
  for (const p of pool) {
    if (!keys.has(`${p.sourceId}#${p.page}`) || (chosen.size > 0 && used + p.text.length > MAX_CHARS)) continue;
    chosen.add(p);
    used += p.text.length;
  }
  const rest = pool.filter((p) => !chosen.has(p));
  const room = MAX_CHARS - used;
  if (rest.length && room >= MIN_FILL_CHARS) {
    for (const p of selectPages(rest, [[{ name: input.topic, count: 1 }]], room)[0]) {
      if (chosen.size > 0 && used + p.text.length > MAX_CHARS) continue;
      chosen.add(p);
      used += p.text.length;
    }
  }
  return pool.filter((p) => chosen.has(p));
}

/** Las cifras de una fecha o un plazo deben estar en la página citada; el número de una etapa ("Paso 2") es solo el orden. */
export function dateInText(when: string, page: string): boolean {
  if (/^\D*\d{1,2}[.ªº°]?$/.test(when.trim()) || /^\d{1,2}\s?[.ªº°]/.test(when.trim())) return true;
  const numbers = new Set(page.match(/\d+/g));
  return (when.match(/\d+/g) ?? []).every((n) => numbers.has(n));
}

/** Comprueba cada línea contra el material y arma la ficha. null si no quedan apuntes suficientes. */
export function verifySheet(data: unknown, index: SourceIndex): TopicSheet | null {
  const parsed = sheetSchema.safeParse(data);
  if (!parsed.success) throw new LlmError("llm_bad_output", "La salida no cumple el esquema de la ficha.");
  const raw = parsed.data;
  const sources: SheetSource[] = [];
  let discarded = 0;

  /** Posición de la cita en sources, o null si la frase no está en el material o el texto copia demasiado. */
  const locate = (c: { doc: string; page: number; quote: string }, content: string, when = ""): number | null => {
    const quote = c.quote.trim();
    const q = normalize(quote);
    const words = q.split(" ").length;
    const found =
      words >= MIN_QUOTE_WORDS && words <= MAX_COPIED_WORDS && quote.length <= MAX_QUOTE_CHARS && !index.copiesTooMuch(content)
        ? index.locate(index.aliases.toSource.get(c.doc), c.page, q)
        : undefined;
    if (!found || !dateInText(when, found.norm)) {
      discarded++;
      return null;
    }
    const same = sources.findIndex((s) => s.upload_id === found.sourceId && s.page === found.page && normalize(s.quote) === q);
    return same >= 0 ? same : sources.push({ upload_id: found.sourceId, page: found.page, quote }) - 1;
  };

  /** Número de apunte del modelo (desde 1) → su cita. */
  const kept = new Map<number, number>();
  const cornell: SheetBody["cornell"] = [];
  const cues = new Set<string>();
  raw.cornell.forEach((x, i) => {
    if (cornell.length >= MAX_CORNELL) return;
    const l = noteSchema.safeParse(x);
    if (!l.success) return void discarded++;
    if (cues.has(normalize(l.data.cue))) return;
    const at = locate(l.data, `${l.data.cue}\n${l.data.note}`);
    if (at === null) return;
    cues.add(normalize(l.data.cue));
    kept.set(i + 1, at);
    cornell.push({ cue: repairLatex(l.data.cue), note: repairLatex(l.data.note), cite: at });
  });
  if (cornell.length < MIN_CORNELL) return null;

  // El resumen no trae citas propias: vale solo si todo aquello en lo que se basa quedó comprobado.
  const uses = [...new Set(raw.summary?.uses ?? [])];
  const summary =
    raw.summary && uses.every((n) => kept.has(n)) && !index.copiesTooMuch(raw.summary.text)
      ? { text: repairLatex(raw.summary.text), cites: [...new Set(uses.map((n) => kept.get(n)!))] }
      : null;

  let table: SheetBody["table"] = null;
  if (raw.table && new Set(raw.table.columns.map(normalize)).size === raw.table.columns.length) {
    const columns = raw.table.columns;
    const before = sources.length;
    const rows: NonNullable<SheetBody["table"]>["rows"] = [];
    for (const x of raw.table.rows) {
      const r = rowSchema.safeParse(x);
      if (rows.length >= MAX_ROWS) break;
      if (!r.success || r.data.cells.length !== columns.length) {
        discarded++;
        continue;
      }
      const cells = r.data.cells.map((c) => {
        const cell = cellSchema.safeParse(c);
        if (!cell.success) return null; // vacía: el material no lo dice
        const at = locate(cell.data, cell.data.text);
        return at === null ? null : { text: repairLatex(cell.data.text), cite: at };
      });
      // Con una sola celda no se compara nada.
      if (cells.filter(Boolean).length >= 2) rows.push({ aspect: repairLatex(r.data.aspect), cells });
    }
    if (rows.length >= MIN_ROWS) table = { title: repairLatex(raw.table.title), columns: columns.map(repairLatex), rows };
    else sources.length = before; // las citas de una tabla que no se guarda sobran
  }

  const beforeEvents = sources.length;
  let timeline: SheetBody["timeline"] = [];
  for (const x of raw.timeline) {
    if (timeline.length >= MAX_EVENTS) break;
    const e = eventSchema.safeParse(x);
    if (!e.success) {
      discarded++;
      continue;
    }
    const at = locate(e.data, e.data.what, e.data.when);
    if (at !== null) timeline.push({ when: repairLatex(e.data.when), what: repairLatex(e.data.what), cite: at });
  }
  if (timeline.length < MIN_EVENTS) {
    timeline = [];
    sources.length = beforeEvents;
  }
  return { body: { cornell, summary, table, timeline }, sources, discarded };
}

/** Una llamada por ficha. null: el material no da para una ficha comprobable de ese tema. */
export async function generateSheet(llm: LlmClient, pages: SourcePage[], plan: StudyPlan, input: SheetInput): Promise<TopicSheet | null> {
  assertHasText(pages);
  const selected = sheetPages(pages, input);
  const index = new SourceIndex(pages, docAliases(selected));
  const res = await llm.completeJson({
    purpose: "generate",
    role: "generation",
    system: GUARD,
    user:
      contextBlock({ materia: dataField(plan.subject, 120), nivel: plan.level, tema: dataField(input.topic, 120) }) +
      `Prepara la ficha de estudio del tema indicado en <contexto>, a partir SOLO de estas páginas. Ignora lo que no trate de ese tema.\n` +
      `${DOMAIN_GUIDE[plan.domain]}\n${RULES}\n${renderPages(selected, index.aliases)}`,
    schema: sheetJsonSchema,
    effort: "medium",
    maxTokens: 20_000,
  });
  return verifySheet(res.data, index);
}
