import { describe, expect, it } from "vitest";
import { FakeLlm } from "@/lib/llm/fake";
import { JobPaused } from "@/lib/llm/resumable";
import { LlmError, type JsonRequest } from "@/lib/llm/types";
import { FARMACO } from "@/lib/study/core/__fixtures__/material";
import type { SheetBody, SheetSource } from "@/lib/study/core/sheet";
import { DEFAULT_PREFERENCES, type StudyPreferences } from "@/lib/study/preferences";
import {
  planFromSaved,
  runGenerationJob,
  toItemRows,
  type GenerationJob,
  type GenerationPort,
  type ItemRow,
  type JobResult,
  type MaterialPage,
  type PracticeContext,
  type SavedPlan,
} from "./run";

/** El material de ejemplo, con un trozo que cubre las páginas 1-3. */
const PAGES: MaterialPage[] = FARMACO.map((p) => ({ ...p, chunks: [{ id: "chunk-1", page_start: 1, page_end: 3, content: FARMACO.map((x) => x.text).join(" "), topic_id: null }] }));

const classification = {
  subject: "Farmacología cardiovascular",
  domain: "medicina_salud",
  level: "universitario",
  language: "es",
  confidence: 0.92,
  rationale: "Fármacos y efectos adversos.",
};

const card = (page: number, quote: string) => ({
  type: "flashcard",
  format: "definicion",
  origin: "inspirado",
  front: "¿Qué efecto adverso tienen los IECA?",
  back: "Tos seca.",
  options: [],
  solution_steps: [],
  doc: "d1",
  page,
  quote,
});

const mcq = {
  type: "mcq",
  format: "caso_clinico",
  origin: "inspirado",
  front: "Paciente con tos seca tras iniciar enalapril. ¿Mecanismo?",
  back: "acumulación de bradicinina",
  options: ["bloqueo beta1", "acumulación de bradicinina", "hipopotasemia", "vasodilatación directa"],
  solution_steps: [],
  doc: "d1",
  page: 3,
  quote: "El efecto adverso más grave es el angioedema",
};

function llm(extra: Partial<Record<JsonRequest["purpose"], () => unknown>> = {}) {
  return new FakeLlm((req) => {
    if (extra[req.purpose]) return extra[req.purpose]!();
    if (req.purpose === "classify") return classification;
    if (req.purpose === "mock" && req.role === "planning") {
      return { question_count: 2, mcq_percent: 100, open_percent: 0, exercise_percent: 0, options_per_question: 4, time_limit_min: 30, difficulty: 2, topics: [{ name: "IECA", weight: 100 }], style_notes: "" };
    }
    return {
      items: [
        card(3, "pueden causar tos seca persistente por acumulación de bradicinina"),
        card(1, "los betabloqueantes curan la diabetes"), // inventada: se descarta
        mcq,
      ],
    };
  });
}

class MemoryPort implements GenerationPort {
  pages = PAGES;
  plans: { id: string; plan: SavedPlan }[] = [];
  items: (ItemRow & { id: string })[] = [];
  mocks: { id: string; title: string; itemIds: string[]; time_limit_min: number; warnings: string[] }[] = [];
  finished: { id: string; ref: string | null; result: JobResult }[] = [];
  failed: { id: string; code: string; retry: number | null }[] = [];

  async loadPages() {
    return this.pages;
  }
  async latestPlan() {
    return this.plans.at(-1)?.plan ?? null;
  }
  prefs: StudyPreferences | null = null;
  async preferences() {
    return this.prefs;
  }
  async topicNames() {
    return ["Antihipertensivos"];
  }
  async savePlan(_job: GenerationJob, plan: { subject: string; domain: string; level: string; confidence: number; rationale: string }) {
    const id = `plan-${this.plans.length + 1}`;
    this.plans.push({ id, plan: { subject: plan.subject, domain: plan.domain, level: plan.level, confidence: plan.confidence, rationale: plan.rationale } });
    return id;
  }
  async saveItems(_job: GenerationJob, rows: ItemRow[]) {
    const ids = rows.map((_, i) => `item-${this.items.length + i + 1}`);
    rows.forEach((r, i) => this.items.push({ ...r, id: ids[i] }));
    return ids;
  }
  async saveMock(_job: GenerationJob, mock: { title: string; time_limit_min: number; warnings: string[] }, itemIds: string[]) {
    const id = `mock-${this.mocks.length + 1}`;
    this.mocks.push({ id, title: mock.title, itemIds, time_limit_min: mock.time_limit_min, warnings: mock.warnings });
    return id;
  }
  topic: { topic: string; cited: { sourceId: string; page: number }[] } | null = { topic: "IECA", cited: [] };
  sheets: { job: string; body: SheetBody; sources: SheetSource[] }[] = [];
  async sheetTopic() {
    return this.topic;
  }
  async saveSheet(job: GenerationJob, sheet: { body: SheetBody; sources: SheetSource[] }) {
    this.sheets = [...this.sheets.filter((x) => x.job !== job.id), { job: job.id, ...sheet }];
    return `sheet-${job.id}`;
  }
  async countMocks() {
    return this.mocks.length;
  }
  progressLog: number[] = [];
  async existingItems() {
    return this.items.filter((i) => i.type === "flashcard").map((i) => ({ front: i.body.front, back: i.body.back }));
  }
  practice: PracticeContext = { weak: [], focusTopic: null, previousBlueprint: null, generations: 0 };
  async practiceContext() {
    return this.practice;
  }
  liveCreated: number[] = [];
  async setProgress(_id: string, n: number, result?: JobResult) {
    this.progressLog.push(n);
    if (result) this.liveCreated.push(result.created);
  }
  /** Tarjetas de cada llamada a appendCards, con el trabajo que las creó. */
  cardJobs: string[] = [];
  async savedCards() {
    return this.items.filter((i) => i.type === "flashcard").map((i, n) => ({ front: i.body.front, back: i.body.back, sourceId: i.source_upload_id, page: i.source_page, jobId: this.cardJobs[n] ?? null }));
  }
  async appendCards(j: GenerationJob, rows: ItemRow[]) {
    rows.forEach((r) => {
      this.items.push({ ...r, id: `item-${this.items.length + 1}` });
      this.cardJobs.push(j.id);
    });
    return rows.length;
  }
  active = true;
  async isActive() {
    return this.active;
  }
  paused: { id: string; code: string; until: Date }[] = [];
  async pause(j: GenerationJob, code: string, until: Date) {
    this.paused.push({ id: j.id, code, until });
  }
  async finish(id: string, ref: string | null, result: JobResult) {
    this.finished.push({ id, ref, result });
  }
  async fail(id: string, code: string, retry: number | null) {
    this.failed.push({ id, code, retry });
  }
}

const job = (kind: GenerationJob["kind"], params: GenerationJob["params"] = {}, attempts = 1): GenerationJob => ({
  id: "job-1",
  owner_id: "owner-1",
  course_id: "course-1",
  kind,
  params,
  attempts,
});

describe("runGenerationJob", () => {
  it("si se acaba el tiempo del tramo, se pausa sin marcar error ni guardar nada", async () => {
    const port = new MemoryPort();
    const paused = { completeJson: () => Promise.reject(new JobPaused()) };
    const res = await runGenerationJob(port, paused, job("flashcards", { count: 5 }), "fake-model");
    expect(res).toEqual({ status: "tramo", advanced: false });
    expect(port.failed).toHaveLength(0);
    expect(port.items).toHaveLength(0);
  });

  it("plan: clasifica el material y guarda el plan", async () => {
    const port = new MemoryPort();
    const res = await runGenerationJob(port, llm(), job("plan"), "fake-model");
    expect(res).toMatchObject({ status: "hecho", resultRef: "plan-1" });
    expect(port.plans[0].plan.domain).toBe("medicina_salud");
    expect(port.finished[0].result.pages_without_text).toBe(1); // la página 2 está en blanco
  });

  it("flashcards: las preferencias del estudiante llegan al modelo", async () => {
    const port = new MemoryPort();
    port.prefs = { ...DEFAULT_PREFERENCES, answer_style: "breve" };
    const fake = llm();
    await runGenerationJob(port, fake, job("flashcards", { count: 5 }), "fake-model");
    expect(fake.calls.filter((c) => c.purpose === "generate").every((c) => c.user.includes("respuestas muy breves"))).toBe(true);
    expect(fake.calls.some((c) => c.user.includes("temas_existentes: Antihipertensivos"))).toBe(true);
  });

  it("flashcards: crea el plan si falta y guarda solo ítems con cita real y su trozo", async () => {
    const port = new MemoryPort();
    const res = await runGenerationJob(port, llm(), job("flashcards", { count: 5 }), "fake-model");
    expect(res.status).toBe("hecho");
    expect(port.plans).toHaveLength(1);
    expect(port.items.length).toBeGreaterThan(0);
    for (const it of port.items) {
      expect(it.source_chunk_id).toBe("chunk-1");
      expect(it.source_upload_id).toBe("up-farmaco");
      expect(it.source_page).toBe(3);
    }
    expect(port.items.some((i) => i.source_quote.includes("diabetes"))).toBe(false);
    expect(port.finished[0].result.discarded).toBeGreaterThan(0);
  });

  it("informa progreso creciente por etapas, sin pasar de 99 antes de terminar", async () => {
    const port = new MemoryPort();
    await runGenerationJob(port, llm(), job("flashcards", { count: 5 }), "fake-model");
    expect(port.progressLog.length).toBeGreaterThan(2);
    expect([...port.progressLog].sort((a, b) => a - b)).toEqual(port.progressLog);
    expect(Math.max(...port.progressLog)).toBeLessThan(100);
  });

  it("no repite tarjetas al generar de nuevo sobre el mismo material", async () => {
    const port = new MemoryPort();
    await runGenerationJob(port, llm(), job("flashcards", { count: 5 }), "fake-model");
    const first = port.items.length;
    await runGenerationJob(port, llm(), { ...job("flashcards", { count: 5 }), id: "job-2" }, "fake-model");
    expect(port.items.length).toBe(first);
  });

  it("reutiliza el plan vigente (también el corregido por el estudiante)", async () => {
    const port = new MemoryPort();
    port.plans.push({ id: "p0", plan: { subject: "Cálculo", domain: "matematica", level: "", confidence: 0.3, rationale: "" } });
    const fake = llm();
    await runGenerationJob(port, fake, job("exercises", { count: 3 }), "fake-model");
    expect(fake.calls.some((c) => c.purpose === "classify")).toBe(false);
    expect(port.plans).toHaveLength(1);
  });

  it("simulacro: guarda las preguntas en orden y el examen con su tiempo", async () => {
    const port = new MemoryPort();
    const res = await runGenerationJob(port, llm(), job("mock", { count: 2, time_limit_min: 30 }), "fake-model");
    expect(res).toMatchObject({ status: "hecho", resultRef: "mock-1" });
    expect(port.mocks[0].title).toBe("Simulacro 1");
    expect(port.mocks[0].itemIds.length).toBe(port.items.length);
    expect(port.mocks[0].time_limit_min).toBe(30);
  });

  it("sin texto: error sin_texto y sin reintento ni llamadas al modelo", async () => {
    const port = new MemoryPort();
    port.pages = PAGES.map((p) => ({ ...p, text: " " }));
    const fake = llm();
    const res = await runGenerationJob(port, fake, job("flashcards"), "fake-model");
    expect(res).toEqual({ status: "error", errorCode: "sin_texto", retry: false });
    expect(fake.calls).toHaveLength(0);
  });

  it("proveedor caído: reintenta con espera creciente hasta 3 intentos", async () => {
    const down = () => {
      throw new LlmError("llm_unavailable", "caído");
    };
    const port = new MemoryPort();
    const first = await runGenerationJob(port, llm({ classify: down }), job("plan", {}, 1), "m");
    expect(first).toMatchObject({ status: "error", retry: true });
    expect(port.failed[0].retry).toBe(120);
    const last = await runGenerationJob(port, llm({ classify: down }), job("plan", {}, 3), "m");
    expect(last).toMatchObject({ status: "error", retry: false });
  });

  it("tope de gasto: error estable sin reintento", async () => {
    const over = () => {
      throw new LlmError("llm_budget_exceeded", "tope");
    };
    const port = new MemoryPort();
    const res = await runGenerationJob(port, llm({ classify: over }), job("plan"), "m");
    expect(res).toEqual({ status: "error", errorCode: "llm_budget_exceeded", retry: false });
  });
});

describe("práctica", () => {
  it("ejercicios de un tema: el tema va al prompt y todo queda en ese tema", async () => {
    const port = new MemoryPort();
    port.practice = { ...port.practice, focusTopic: "IECA" };
    const fake = llm();
    await runGenerationJob(port, fake, job("exercises", { count: 3, focus_topic_id: "t1", difficulty: "avanzado" }), "m");
    const gen = fake.calls.find((c) => c.purpose === "generate")!;
    expect(gen.user).toContain("reparto_por_tema: IECA: 4");
    expect(gen.user).toContain("Dificultad alta");
    expect(port.items.map((i) => i.topic_name)).toEqual(["IECA"]);
  });

  it("temas flojos: solo pesan si se piden", async () => {
    const port = new MemoryPort();
    port.practice = { ...port.practice, weak: [{ name: "Diuréticos", weight: 0.8 }] };
    const fake = llm();
    await runGenerationJob(port, fake, job("exercises", { count: 3 }), "m");
    await runGenerationJob(port, fake, job("exercises", { count: 3, focus: "flojos" }), "m");
    const gens = fake.calls.filter((c) => c.purpose === "generate");
    expect(gens[0].user).not.toContain("Diuréticos");
    expect(gens[1].user).toContain("Diuréticos");
  });

  it("si no se puede leer el contexto, genera igual", async () => {
    const port = new MemoryPort();
    port.practiceContext = async () => Promise.reject(new Error("db"));
    expect((await runGenerationJob(port, llm(), job("mock", { count: 2 }), "m")).status).toBe("hecho");
  });
});

describe("flashcards que se pausan y se retoman", () => {
  const PHRASES = [
    "Los betabloqueantes reducen la frecuencia cardiaca",
    "Están contraindicados en el asma grave",
    "el bloqueo beta2 puede provocar broncoespasmo",
    "pueden causar tos seca persistente por acumulación de bradicinina",
    "El efecto adverso más grave es el angioedema",
  ];
  const NAMES = ["propranolol", "salbutamol", "broncoespasmo severo", "enalapril", "angioedema facial"];
  const five = (from: number, to: number) => ({ items: PHRASES.slice(from, to).map((q, i) => ({ ...card(i + from < 3 ? 1 : 3, q), front: `¿Qué relación tiene ${NAMES[i + from]} aquí?`, back: `Respuesta ${NAMES[i + from]} detallada` })) });
  const quota = (retryAt?: Date) => new LlmError("llm_quota_day", "x", undefined, retryAt);
  const fail = (e: Error) => () => {
    throw e;
  };

  it("se acaba el tiempo del tramo: conserva lo creado, avisa que avanzó y no marca fallo", async () => {
    const port = new MemoryPort();
    let n = 0;
    const first = llm({ generate: () => (n++ === 0 ? five(0, 2) : fail(new JobPaused())()) });
    expect(await runGenerationJob(port, first, job("flashcards", { count: 5 }), "m")).toEqual({ status: "tramo", advanced: true });
    expect(port.items).toHaveLength(2);
    expect(port.failed).toEqual([]);
  });

  it("sin cuota a mitad: conserva lo creado, queda en pausa hasta la renovación y luego completa solo lo que falta", async () => {
    const port = new MemoryPort();
    const until = new Date("2026-12-29T08:10:00Z");
    let n = 0;
    const first = llm({ generate: () => (n++ === 0 ? five(0, 2) : fail(quota(until))()) });
    const res = await runGenerationJob(port, first, job("flashcards", { count: 5 }), "m");
    expect(res).toEqual({ status: "pausado", errorCode: "llm_quota_day", until });
    expect(port.items).toHaveLength(2);
    expect(port.liveCreated.at(-1)).toBe(2);
    expect(port.failed).toEqual([]);

    const second = llm({ generate: () => five(0, 5) });
    await runGenerationJob(port, second, job("flashcards", { count: 5 }), "m");
    expect(port.items).toHaveLength(5);
    expect(port.finished.at(-1)!.result).toMatchObject({ created: 5, requested: 5 });
    expect(second.calls.some((c) => c.purpose === "classify")).toBe(false);
  });

  it("si ya estaban todas guardadas, termina sin llamar al modelo", async () => {
    const port = new MemoryPort();
    await runGenerationJob(port, llm({ generate: () => five(0, 5) }), job("flashcards", { count: 5 }), "m");
    const again = llm();
    await runGenerationJob(port, again, job("flashcards", { count: 5 }), "m");
    expect(again.calls).toHaveLength(0);
    expect(port.items).toHaveLength(5);
  });

  it("la pausa vale para cualquier generación, y no dura más de una semana", async () => {
    const port = new MemoryPort();
    const down = llm({ classify: fail(quota()) });
    expect((await runGenerationJob(port, down, job("plan"), "m")).status).toBe("pausado");
    expect(port.paused[0].until.getTime()).toBeGreaterThan(Date.now());
    const old = { ...job("plan"), created_at: new Date(Date.now() - 8 * 86_400_000).toISOString() };
    expect(await runGenerationJob(port, down, old, "m")).toMatchObject({ status: "error", errorCode: "llm_quota_day", retry: false });
  });

  it("si se acaban los reintentos con tarjetas ya creadas, las entrega con aviso en vez de un error", async () => {
    const port = new MemoryPort();
    let n = 0;
    const flaky = llm({ generate: () => (n++ === 0 ? five(0, 2) : fail(new LlmError("llm_unavailable", "x"))()) });
    const res = await runGenerationJob(port, flaky, job("flashcards", { count: 5 }, 3), "m");
    expect(res).toMatchObject({ status: "hecho", result: { created: 2, requested: 5, warnings: ["incompleto"] } });
  });

  it("cancelado: no llama a generar", async () => {
    const port = new MemoryPort();
    port.active = false;
    const fake = llm();
    await runGenerationJob(port, fake, job("flashcards", { count: 5 }), "m");
    expect(fake.calls.filter((c) => c.purpose === "generate")).toHaveLength(0);
  });
});

describe("ficha de tema", () => {
  const cite = (page: number, quote: string) => ({ doc: "d1", page, quote });
  const good = {
    cornell: [
      { cue: "¿Qué reducen?", note: "La frecuencia.", ...cite(1, "Los betabloqueantes reducen la frecuencia cardiaca y la contractilidad") },
      { cue: "¿Cuándo no?", note: "En el asma grave.", ...cite(1, "Están contraindicados en el asma grave porque el bloqueo") },
      { cue: "¿Por qué hay tos?", note: "Por la bradicinina.", ...cite(3, "tos seca persistente por acumulación de bradicinina") },
    ],
    summary: { text: "Resumen.", uses: [1] },
    table: { title: "", columns: [], rows: [] },
    timeline: [],
  };
  const sheetJob = (attempts = 1) => ({ ...job("sheet", {}, attempts), params: { focus_topic_id: "t1" } });

  it("la guarda con sus fuentes, y un reintento del mismo trabajo no la duplica", async () => {
    const port = new MemoryPort();
    const res = await runGenerationJob(port, llm({ generate: () => good }), sheetJob(), "m");
    expect(res).toMatchObject({ status: "hecho", resultRef: "sheet-job-1", result: { created: 1 } });
    await runGenerationJob(port, llm({ generate: () => good }), sheetJob(2), "m");
    expect(port.sheets).toHaveLength(1);
    expect(port.sheets[0].sources[2]).toEqual({ upload_id: "up-farmaco", page: 3, quote: "tos seca persistente por acumulación de bradicinina" });
  });

  it("sin apuntes comprobables o sin tema termina con su código y no guarda nada", async () => {
    const port = new MemoryPort();
    expect(await runGenerationJob(port, llm({ generate: () => ({ ...good, cornell: [] }) }), sheetJob(), "m")).toMatchObject({ errorCode: "sin_items", retry: false });
    port.topic = null;
    expect(await runGenerationJob(port, llm(), sheetJob(), "m")).toMatchObject({ errorCode: "sin_tema", retry: false });
    expect(port.sheets).toHaveLength(0);
  });

  it("si se canceló mientras corría, no sustituye la vigente", async () => {
    const port = new MemoryPort();
    port.active = false;
    await runGenerationJob(port, llm({ generate: () => good }), sheetJob(), "m");
    expect(port.sheets).toHaveLength(0);
  });

  it("se pausa por cuota y por tramo como las demás", async () => {
    const port = new MemoryPort();
    const boom = (e: Error) => () => {
      throw e;
    };
    expect((await runGenerationJob(port, llm({ generate: boom(new LlmError("llm_quota_day", "x")) }), sheetJob(), "m")).status).toBe("pausado");
    expect((await runGenerationJob(port, llm({ generate: boom(new JobPaused()) }), sheetJob(), "m")).status).toBe("tramo");
  });
});

describe("toItemRows", () => {
  const item = {
    type: "flashcard" as const,
    format: "Formato Raro!",
    origin: "inspirado" as const,
    front: "a",
    back: "b",
    options: [],
    solution_steps: [],
    source: { source_id: "up-farmaco", page: 1, quote: "Los  BETABLOQUEANTES reducen la frecuencia cardiaca" },
  };

  it("resuelve el trozo que contiene la cita (sin distinguir mayúsculas ni espacios)", () => {
    const ok = toItemRows([item], PAGES, null, true);
    expect(ok.rows[0]).toMatchObject({ format: "", topic_id: null, in_mock: true, source_chunk_id: "chunk-1" });
  });

  it("descarta si la página no tiene trozo, si la cita no está en el trozo o si el trozo es de otro tema", () => {
    expect(toItemRows([{ ...item, source: { ...item.source, page: 9 } }], PAGES, null).unresolved).toBe(1);
    expect(toItemRows([{ ...item, source: { ...item.source, quote: "frase que no aparece" } }], PAGES, null).unresolved).toBe(1);
    expect(toItemRows([item], PAGES, "tema-b").unresolved).toBe(1);
  });
});

describe("planFromSaved", () => {
  it("la metodología sale de la tabla según el dominio guardado", () => {
    const p = planFromSaved({ subject: "Cálculo", domain: "matematica", level: "", confidence: 0.2, rationale: "" });
    expect(p.domain).toBe("matematica");
    expect(p.fallback_used).toBe(false);
    expect(planFromSaved({ subject: "x", domain: "astrologia", level: "", confidence: 1, rationale: "" }).domain).toBe("general");
  });
});
