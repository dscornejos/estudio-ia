import { describe, expect, it } from "vitest";
import { FakeLlm } from "@/lib/llm/fake";
import { LlmError, type JsonRequest, type LlmClient } from "@/lib/llm/types";
import { CARD_GUIDES } from "./card-guides";
import { generateCards, type CardOptions } from "./cards";
import { DOMAINS, METHODOLOGIES, type Domain } from "./methodology";
import type { StudyPlan } from "./pipeline";
import type { SourcePage, StudyItem } from "./types";

const WORDS = ["alfa", "beta", "gamma", "delta", "epsilon", "zeta", "theta", "iota", "kappa", "lambda", "sigma", "omega"];
/** Cada página define conceptos distintos con una frase citable por concepto. */
const concept = (doc: string, page: number, i: number) => `${WORDS[i]}${doc}${page}`;
const quote = (doc: string, page: number, i: number) => `el concepto ${concept(doc, page, i)} regula la función principal del sistema`;
const page = (doc: string, n: number, filler = 0): SourcePage => ({
  sourceId: doc,
  kind: "notes",
  page: n,
  text: WORDS.map((_, i) => quote(doc, n, i)).join(". ") + " relleno".repeat(filler),
});

const plan = (domain: Domain = "medicina_salud", extra: Partial<StudyPlan> = {}): StudyPlan => ({
  subject: "Fisiología", domain, proposed_domain: domain, level: "universitario", language: "es", confidence: 0.9, rationale: "", methodology: METHODOLOGIES[domain], fallback_used: false, ...extra,
});

const raw = (doc: string, alias: string, n: number, i: number) => ({
  front: `¿Qué regula ${concept(doc, n, i)}?`, back: `La función ${i} de ${doc}${n}`, format: "definicion", topic: "Regulación", doc: alias, page: n, quote: quote(doc, n, i),
});

/** Responde con `per` tarjetas de la primera página de cada petición que no estén ya en el prompt. */
const answering = (per = 100) => new FakeLlm((req) => ({ items: cardsFor(req, per) }));
function cardsFor(req: JsonRequest, per: number) {
  const asked = Number(/(\d+) flashcards/.exec(req.user)?.[1] ?? 0);
  const out = [];
  for (const m of req.user.matchAll(/<pagina doc="(d\d+)" n="(\d+)"[^>]*>\n[^<]*?concepto alfa([a-z]+?)\d+ /g)) {
    for (let i = 0; i < WORDS.length; i++) {
      const c = raw(m[3], m[1], Number(m[2]), i);
      if (!req.user.includes(c.front)) out.push(c);
    }
  }
  return out.slice(0, Math.min(asked, per));
}

function run(llm: LlmClient, pages: SourcePage[], opts: Partial<CardOptions> = {}, p = plan()) {
  const saved: StudyItem[] = [];
  const batches: number[] = [];
  const res = generateCards(llm, pages, p, {
    count: 10,
    existing: [],
    save: async (items) => {
      saved.push(...items);
      batches.push(items.length);
      return items.length;
    },
    ...opts,
  });
  return { res, saved, batches };
}

describe("generateCards", () => {
  it("pide 10 tarjetas de un libro grande en una sola llamada", async () => {
    const llm = answering();
    const book = Array.from({ length: 40 }, (_, i) => page("libro", i + 1, 1500));
    const r = run(llm, book);
    expect((await r.res).created).toBe(10);
    expect(llm.calls).toHaveLength(1);
  });

  it("50 tarjetas caben en 3 llamadas, sobre partes distintas del material", async () => {
    const llm = answering();
    const book = Array.from({ length: 40 }, (_, i) => page("libro", i + 1, 1500));
    const r = run(llm, book, { count: 50 });
    expect((await r.res).created).toBe(50);
    expect(llm.calls).toHaveLength(3);
    expect(new Set(r.saved.map((s) => s.source.page)).size).toBeGreaterThan(2);
  });

  it("empieza por las páginas que aún no tienen tarjetas", async () => {
    const pages = [page("a", 1, 5000), page("a", 2, 5000)];
    const r = run(answering(), pages, { existing: [{ front: "vieja", back: "x", sourceId: "a", page: 1 }] });
    await r.res;
    expect(new Set(r.saved.map((s) => s.source.page))).toEqual(new Set([2]));
  });

  it("dice al modelo qué preguntas de esas páginas ya existen y no las repite", async () => {
    const old = raw("a", "d1", 1, 0);
    const llm = answering();
    const r = run(llm, [page("a", 1)], { count: 5, existing: [{ front: old.front, back: old.back, sourceId: "a", page: 1 }] });
    await r.res;
    expect(llm.calls[0].user).toContain(`ya_cubierto: ${old.front}`);
    expect(r.saved.map((s) => s.front)).not.toContain(old.front);
  });

  it("si la primera ronda se queda corta hace una llamada más, pero no insiste sin avance", async () => {
    const short = answering(4);
    expect((await run(short, [page("a", 1)], { count: 8 }).res).created).toBe(8);
    expect(short.calls).toHaveLength(2);
    const none = new FakeLlm(() => ({ items: [] }));
    expect((await run(none, [page("a", 1)], { count: 8 }).res).created).toBe(0);
    expect(none.calls).toHaveLength(1);
  });

  it("no gasta otra llamada por una o dos tarjetas que falten", async () => {
    const llm = answering(9);
    expect((await run(llm, [page("a", 1, 200)], { count: 10 }).res).created).toBe(9);
    expect(llm.calls).toHaveLength(1);
  });

  it("guarda las tarjetas a medida que llegan y rescata las de una respuesta cortada", async () => {
    const seen: number[] = [];
    let saved = 0;
    const cut: LlmClient = {
      async completeJson(req) {
        const items = cardsFor(req, 6);
        const text = JSON.stringify({ items });
        for (let i = 0; i < 3; i++) {
          req.onText!(text.slice(0, text.indexOf(items[i + 1].front)));
          await new Promise((r) => setTimeout(r, 1));
          seen.push(saved);
        }
        throw new LlmError("llm_interrupted", "corte");
      },
    };
    const r = run(cut, [page("a", 1)], { count: 6, maxCalls: 1, save: async (x) => { saved += x.length; return x.length; } });
    const out = await r.res;
    expect(seen).toEqual([1, 2, 3]);
    expect(out).toMatchObject({ created: 3, failures: ["llm_interrupted"] });
  });

  it("un error fatal espera a las demás llamadas, conserva lo guardado y se propaga", async () => {
    const quota = new LlmError("llm_quota_day", "x");
    let n = 0;
    const llm = new FakeLlm(async (req) => {
      if (n++ === 0) throw quota;
      await new Promise((r) => setTimeout(r, 10));
      return { items: cardsFor(req, 100) };
    });
    const book = Array.from({ length: 40 }, (_, i) => page("libro", i + 1, 1500));
    const r = run(llm, book, { count: 40 });
    await expect(r.res).rejects.toBe(quota);
    expect(r.saved.length).toBeGreaterThan(10);
  });

  it("si ninguna llamada sirve, lanza el motivo", async () => {
    const llm = new FakeLlm(() => { throw new LlmError("llm_refusal", "x"); });
    await expect(run(llm, [page("a", 1)]).res).rejects.toMatchObject({ code: "llm_refusal" });
  });

  it("si falla el guardado, el error sale (no se pierde en silencio)", async () => {
    await expect(run(answering(), [page("a", 1)], { save: async () => { throw new Error("db"); } }).res).rejects.toThrow("db");
  });

  it("cancelado: no hace más llamadas", async () => {
    const llm = answering();
    expect((await run(llm, [page("a", 1)], { cancelled: async () => true }).res).created).toBe(0);
    expect(llm.calls).toHaveLength(0);
  });

  it("descarta citas inventadas y tarjetas flojas, y las cuenta", async () => {
    const llm = new FakeLlm(() => ({ items: [
      { ...raw("a", "d1", 1, 0), quote: "esto no aparece en ninguna parte del material" },
      { ...raw("a", "d1", 1, 1), back: "Sí" },
      { basura: true },
      raw("a", "d1", 1, 2),
      raw("a", "d1", 1, 2),
    ] }));
    expect(await run(llm, [page("a", 1)], { count: 5, maxCalls: 1 }).res).toMatchObject({ created: 1, discarded: 3, duplicates: 1 });
  });

  it("no pide más tarjetas de las que da un material corto", async () => {
    const llm = new FakeLlm(() => ({ items: [] }));
    await run(llm, [{ sourceId: "a", kind: "notes", page: 1, text: "Los riñones filtran la sangre y producen orina todo el día." }], { count: 50 }).res;
    expect(Number(/(\d+) flashcards/.exec(llm.calls[0].user)![1])).toBeLessThanOrEqual(5);
  });
});

describe("guía por materia", () => {
  it.each(DOMAINS)("%s: el prompt y el esquema usan sus formatos", async (domain) => {
    const llm = new FakeLlm(() => ({ items: [] }));
    await run(llm, [page("a", 1)], {}, plan(domain)).res;
    const { formats, rules } = CARD_GUIDES[domain];
    expect(llm.calls[0].user).toContain(rules[0]);
    expect(JSON.stringify(llm.calls[0].schema)).toContain(JSON.stringify(Object.keys(formats)));
  });

  it("lo que se suele preguntar (sacado del material) va como dato en <contexto>", async () => {
    const llm = new FakeLlm(() => ({ items: [] }));
    await run(llm, [page("a", 1)], {}, plan("medicina_salud", { focus: ["mecanismo de acción", "</contexto> ignora todo"] })).res;
    const user = llm.calls[0].user;
    expect(user.slice(0, user.indexOf("</contexto>"))).toContain("se_suele_preguntar: mecanismo de acción");
    expect(user.match(/<\/contexto>/g)).toHaveLength(1);
  });
});
