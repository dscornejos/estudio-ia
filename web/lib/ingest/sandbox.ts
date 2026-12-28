import { fork } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_EXTRACT_LIMITS, type ExtractErrorCode, type ExtractLimits, type ExtractResult } from "./types";

/**
 * Extracción en un proceso hijo aislado (REQ-018): memoria (--max-old-space-size), tiempo (SIGKILL),
 * env mínimo sin secretos y stdio sin heredar. Un fallo del hijo nunca afecta al padre ni a otros trabajos.
 *
 * Aislamiento de red: NO se hace aquí. Node no tiene sandbox de red; debe aplicarse a nivel de
 * despliegue (contenedor/namespace sin red de salida para el worker de extracción).
 *
 * Modelo de permisos de Node (`--permission --allow-fs-read=...`): opt-in con `permissionModel: true`.
 * NO funciona con tsx en Node 22.23: tsx llama fs.existsSync sobre rutas fuera de la lista (isFsCaseSensitive)
 * y el hijo muere (se reporta out_of_memory) aunque se permita el archivo, web/ y /tmp. Debería funcionar con
 * el hijo compilado a JS (useTsx: false), pero no está verificado. Por eso está desactivado por defecto.
 */
export type SandboxOptions = {
  /** Ruta del hijo; por defecto sandbox-child.ts junto a este archivo. */
  childPath?: string;
  /** false si el padre corre JS compilado y el hijo es un .js (no usa tsx). */
  useTsx?: boolean;
  /** Activa `--permission` con lectura restringida. */
  permissionModel?: boolean;
  /** Nombre original (solo para distinguir .md). */
  fileName?: string;
};

const fail = (errorCode: ExtractErrorCode): ExtractResult => ({ ok: false, errorCode });

export function extractInSandbox(
  filePath: string,
  limits: ExtractLimits = DEFAULT_EXTRACT_LIMITS,
  opts: SandboxOptions = {},
): Promise<ExtractResult> {
  const childPath = opts.childPath ?? fileURLToPath(new URL("./sandbox-child.ts", import.meta.url));
  const useTsx = opts.useTsx ?? childPath.endsWith(".ts");
  const execArgv: string[] = [];
  if (useTsx) {
    // Se resuelve desde el directorio de trabajo (web/). Como texto, para que Next no empaquete tsx.
    execArgv.push("--import", "tsx");
  }
  execArgv.push(`--max-old-space-size=${limits.maxMemoryMb}`);
  if (opts.permissionModel) {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    execArgv.push("--permission", `--allow-fs-read=${filePath}`, `--allow-fs-read=${root}`);
  }
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV };

  return new Promise<ExtractResult>((resolve) => {
    let settled = false;
    let gotResult = false;
    const child = fork(/* turbopackIgnore: true */ childPath, [], { execArgv, env, stdio: ["ignore", "ignore", "ignore", "ipc"], serialization: "json" });
    const done = (r: ExtractResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      resolve(r);
    };
    const timer = setTimeout(() => done(fail("timeout")), limits.timeoutMs);
    child.on("message", (m) => {
      gotResult = true;
      done(m as ExtractResult);
    });
    child.on("error", () => done(fail("out_of_memory")));
    child.on("exit", () => {
      // Salida sin resultado (OOM, señal, código != 0, código 134): se trata como out_of_memory.
      if (!gotResult) setImmediate(() => done(fail("out_of_memory")));
    });
    child.send({ filePath, fileName: opts.fileName, limits });
  });
}
