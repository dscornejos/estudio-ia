import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chunkPages } from "../ingest/chunk";
import { MAX_ACCOUNT_TEXT, MAX_FILE_TEXT, type Chunk } from "../ingest/types";
import { LlmError, type LlmClient } from "../llm/types";
import { stripInvisible, wellFormed } from "../text/invisible";
import { readInSandbox } from "./sandbox";
import type { OcrEngine, PageReading } from "./types";
import { PAGES_PER_CALL, transcribe } from "./vision";

/**
 * Lee las páginas de un archivo que son una imagen. Va por tramos: guarda cada pocas páginas y, al acabarse el
 * tiempo, devuelve el trabajo a la cola, así un libro escaneado no retiene a los demás trabajos y un corte no
 * pierde lo leído. Las páginas que no se entienden quedan en ocr_todo para pedirlas con IA.
 */
export type OcrJob = {
  id: string;
  upload_id: string | null;
  owner_id: string;
  attempts: number;
  created_at?: string;
  params?: { engine?: OcrEngine } | null;
  result?: { next?: number; total?: number } | null;
};
export type OcrUpload = { id: string; owner_id: string; object_key: string; status: string; ocr_todo: number[]; text_chars: number };

export type SavedGroup = { from: number; next: number; pages: { page: number; text: string }[]; chunks: Chunk[]; done: number[]; progress: number };

export interface OcrPort {
  getUpload(id: string): Promise<OcrUpload | null>;
  download(key: string): Promise<Uint8Array | null>;
  /** Caracteres de texto de toda la cuenta. */
  textUsed(ownerId: string): Promise<number>;
  /** false: el trabajo se canceló, el archivo se borró u otro proceso lo tomó. */
  save(jobId: string, group: SavedGroup): Promise<boolean>;
  /** Anota cuántas páginas tenía por leer al empezar. */
  start(jobId: string, total: number): Promise<void>;
  finish(jobId: string): Promise<void>;
  /** Devuelve el trabajo a la cola. attempts: con cuántos intentos queda. */
  requeue(jobId: string, attempts: number, at: Date, errorCode: string | null): Promise<void>;
  fail(jobId: string, errorCode: string): Promise<void>;
}

export type OcrOutcome = { status: "hecho" | "tramo" | "omitido" } | { status: "pausado" | "reintento" | "error"; errorCode: string };

export type OcrOptions = {
  llm: LlmClient | null;
  /** Instante (ms de reloj) en el que se deja de empezar páginas. */
  until: number;
  childPath?: string;
  /** Para tests. */
  read?: typeof readInSandbox;
  now?: () => number;
};

const MAX_ATTEMPTS = 5;
const GROUP = 8;
const DAY_MS = 86_400_000;

class Stop extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function runOcrJob(port: OcrPort, job: OcrJob, opts: OcrOptions): Promise<OcrOutcome> {
  const now = opts.now ?? Date.now;
  const engine: OcrEngine = job.params?.engine === "ia" ? "ia" : "local";
  let advanced = false;
  let dir: string | null = null;
  try {
    const upload = job.upload_id ? await port.getUpload(job.upload_id) : null;
    if (!upload || upload.status !== "listo") {
      await port.finish(job.id);
      return { status: "omitido" };
    }
    if (engine === "ia" && !opts.llm) throw new Stop("llm_not_configured");
    let next = job.result?.next ?? 0;
    const left = upload.ocr_todo.filter((p) => p > next);
    if (left.length === 0) {
      await port.finish(job.id);
      return { status: "hecho" };
    }
    const total = job.result?.total ?? left.length;
    if (!job.result?.total) await port.start(job.id, total);
    const bytes = await port.download(upload.object_key);
    if (!bytes) throw new Stop("missing_file");
    let used = await port.textUsed(upload.owner_id);
    let inFile = upload.text_chars;
    let seen = total - left.length;

    /** Guarda un grupo de páginas seguidas; false si ya no hay que seguir. */
    const save = async (readings: PageReading[]): Promise<boolean> => {
      const pages = readings.flatMap((r) => (r.status === "leida" ? [{ page: r.page, text: stripInvisible(wellFormed(r.text)).trim() }] : [])).filter((p) => p.text);
      const chars = pages.reduce((n, p) => n + p.text.length, 0);
      if (inFile + chars > MAX_FILE_TEXT) throw new Stop("too_much_text");
      if (used + chars > MAX_ACCOUNT_TEXT) throw new Stop("text_quota");
      seen += readings.length;
      const from = next;
      const to = readings[readings.length - 1].page;
      const ok = await port.save(job.id, {
        from,
        next: to,
        pages,
        chunks: chunkPages(pages.map((p) => ({ ...p, needsOcr: false }))),
        done: readings.filter((r) => r.status !== "ilegible").map((r) => r.page),
        progress: Math.floor((seen / total) * 100),
      });
      next = to;
      used += chars;
      inFile += chars;
      advanced ||= ok;
      return ok;
    };

    dir = await mkdtemp(join(tmpdir(), "lectura-"));
    const file = join(dir, "original");
    await writeFile(file, bytes, { mode: 0o600 });
    const read = opts.read ?? readInSandbox;
    const sandbox = { childPath: opts.childPath };

    if (engine === "ia") {
      for (let i = 0; i < left.length; i += PAGES_PER_CALL) {
        if (i > 0 && now() >= opts.until) return await pause();
        const images: { page: number; jpeg: string }[] = [];
        const readings: PageReading[] = [];
        for await (const p of read(file, left.slice(i, i + PAGES_PER_CALL), "imagen", sandbox)) {
          if (p.status === "imagen") images.push({ page: p.page, jpeg: p.jpeg });
          else readings.push(p);
        }
        readings.push(...(await transcribe(opts.llm!, images)));
        if (!(await save(readings.sort((a, b) => a.page - b.page)))) return { status: "omitido" };
      }
    } else {
      let group: PageReading[] = [];
      for await (const p of read(file, left, "texto", sandbox)) {
        if (p.status === "imagen") continue;
        group.push(p);
        const late = now() >= opts.until;
        if (group.length < GROUP && !late) continue;
        if (!(await save(group))) return { status: "omitido" };
        group = [];
        if (late && p.page !== left[left.length - 1]) return await pause();
      }
      if (group.length > 0 && !(await save(group))) return { status: "omitido" };
    }
    await port.finish(job.id);
    return { status: "hecho" };
  } catch (e) {
    return await failed(e);
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }

  async function pause(): Promise<OcrOutcome> {
    await port.requeue(job.id, 0, new Date(now()), null);
    return { status: "tramo" };
  }

  async function failed(e: unknown): Promise<OcrOutcome> {
    const code = e instanceof Stop || e instanceof LlmError ? e.code : "internal";
    const fresh = !job.created_at || now() - Date.parse(job.created_at) < 7 * DAY_MS;
    // Sin cuota por hoy: sigue solo cuando se renueve, sin gastar intentos.
    if (e instanceof LlmError && e.code === "llm_quota_day" && fresh) {
      await port.requeue(job.id, Math.max(0, job.attempts - 1), e.retryAt ?? new Date(now() + DAY_MS / 4), code);
      return { status: "pausado", errorCode: code };
    }
    const attempts = advanced ? 0 : job.attempts;
    const final = e instanceof Stop || (e instanceof LlmError && ["llm_auth", "llm_budget_exceeded", "llm_quota_day"].includes(e.code));
    if (final || attempts >= MAX_ATTEMPTS) {
      await port.fail(job.id, code);
      return { status: "error", errorCode: code };
    }
    await port.requeue(job.id, attempts, new Date(now() + 60_000 * 2 ** Math.max(0, attempts - 1)), code);
    return { status: "reintento", errorCode: code };
  }
}
