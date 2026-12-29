import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { ChildMode, ChildPage, ChildRequest } from "./types";

/** Una página normal tarda 1 a 5 s; la que pasa de esto no se va a poder leer. */
const PAGE_TIMEOUT_MS = 60_000;
const MEMORY_MB = 1024;

export type OcrSandboxOptions = { childPath?: string; pageTimeoutMs?: number };

/**
 * Lee páginas en un proceso aparte (memoria limitada, sin secretos en el entorno) y las entrega según salen.
 * Si una página lo tumba o lo cuelga, esa queda como ilegible y se sigue con las demás en otro proceso.
 * Dejar de iterar lo detiene.
 */
export async function* readInSandbox(filePath: string, pages: number[], mode: ChildMode, opts: OcrSandboxOptions = {}): AsyncGenerator<ChildPage> {
  let left = pages;
  while (left.length > 0) {
    let served = 0;
    for await (const p of oneChild({ filePath, pages: left, mode }, opts)) {
      served++;
      yield p;
    }
    left = left.slice(served);
    if (left.length > 0) {
      yield { page: left[0], status: "ilegible" };
      left = left.slice(1);
    }
  }
}

async function* oneChild(request: ChildRequest, opts: OcrSandboxOptions): AsyncGenerator<ChildPage> {
  const childPath = opts.childPath ?? fileURLToPath(new URL("./child.ts", import.meta.url));
  const execArgv = [...(childPath.endsWith(".ts") ? ["--import", "tsx"] : []), `--max-old-space-size=${MEMORY_MB}`];
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV };
  const child = fork(/* turbopackIgnore: true */ childPath, [], { execArgv, env, stdio: ["ignore", "ignore", "ignore", "ipc"], serialization: "json" });
  const queue: ChildPage[] = [];
  let ended = false;
  let broken = false;
  let wake: () => void = () => undefined;
  const end = () => {
    ended = true;
    wake();
  };
  child.on("message", (m) => {
    if (m === "fin") return end();
    if (m === "sin_lector") {
      broken = true;
      return end();
    }
    queue.push(m as ChildPage);
    wake();
  });
  child.on("error", end);
  child.on("exit", end);
  child.send(request, () => undefined);
  try {
    for (;;) {
      if (queue.length > 0) {
        yield queue.shift()!;
        continue;
      }
      // Un lector que no arranca es un fallo de la instalación: que el trabajo falle y se vea, en vez de culpar a las páginas.
      if (broken) throw new Error("ocr_engine");
      if (ended) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((r) => {
        wake = r;
        timer = setTimeout(end, opts.pageTimeoutMs ?? PAGE_TIMEOUT_MS);
      });
      clearTimeout(timer);
    }
  } finally {
    child.kill("SIGKILL");
  }
}
