import { createHash } from "node:crypto";
import type { JsonRequest, JsonResponse, LlmClient } from "./types";

/**
 * Generación por tramos: donde un proceso no puede durar más de unos minutos (funciones en la nube),
 * cada respuesta del modelo se guarda y, al acercarse el límite, el trabajo se pausa. El tramo
 * siguiente repite el trabajo desde el principio, pero las llamadas ya hechas salen de lo guardado,
 * sin gastar cuota otra vez.
 */
export class JobPaused extends Error {
  constructor() {
    super("job_paused");
    this.name = "JobPaused";
  }
}

export interface ResponseStore {
  get(key: string): Promise<unknown | undefined>;
  put(key: string, data: unknown): Promise<void>;
}

export type SliceLimits = {
  /** Después de este instante (ms de reloj) no se empieza ninguna llamada nueva. */
  startBefore: number;
  /** En este instante se dejan de esperar las llamadas en curso. */
  stopAt: number;
};

export function requestKey(req: JsonRequest): string {
  const parts = [req.purpose, req.role, req.system, req.user, req.schema, req.effort, req.maxTokens ?? null, ...(req.images ?? []).map((i) => i.base64)];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export type ResumableLlm = LlmClient & {
  /** Espera a que las llamadas en curso terminen y se guarden. */
  settle(): Promise<void>;
  /** Respuestas nuevas guardadas en este tramo. */
  readonly saved: number;
};

export function resumable(llm: LlmClient, store: ResponseStore, limits: SliceLimits, now: () => number = Date.now): ResumableLlm {
  const running = new Set<Promise<unknown>>();
  let saved = 0;

  async function call(req: JsonRequest): Promise<JsonResponse> {
    const key = requestKey(req);
    const hit = await store.get(key);
    if (hit !== undefined) {
      return { data: hit, usage: { purpose: req.purpose, model: "guardado", input_tokens: 0, output_tokens: 0 } };
    }
    if (now() >= limits.startBefore) throw new JobPaused();
    // Al cortar, lo que siga llegando ya no cuenta: el trabajo puede estar corriendo en otro tramo.
    let live = true;
    const onText = req.onText && ((text: string) => void (live && req.onText?.(text)));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new JobPaused()), Math.max(0, limits.stopAt - now()));
    });
    try {
      const res = await Promise.race([llm.completeJson({ ...req, onText }), stop]);
      await store.put(key, res.data);
      saved++;
      return res;
    } finally {
      live = false;
      clearTimeout(timer);
    }
  }

  return {
    completeJson(req) {
      const p = call(req);
      running.add(p);
      const drop = () => void running.delete(p);
      p.then(drop, drop);
      return p;
    },
    async settle() {
      while (running.size) await Promise.allSettled([...running]);
    },
    get saved() {
      return saved;
    },
  };
}
