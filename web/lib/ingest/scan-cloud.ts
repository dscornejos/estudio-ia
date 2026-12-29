import { randomUUID } from "node:crypto";
import type { NetworkPolicy, Sandbox } from "@vercel/sandbox";
import { EXIT, INSTALL_SCRIPT, SCAN_SCRIPT } from "./scan-cloud.sh";

/**
 * Antivirus para la app en la nube (P-053): ClamAV no cabe en la función (necesita más de 1 GB solo para
 * las firmas), así que corre en una máquina aislada del mismo proveedor, dentro del plan gratuito. Se
 * reutiliza una sola, con nombre: se apaga sola y al volver conserva la instalación y las firmas.
 * Mientras hay un archivo dentro solo puede salir a la red hacia el servidor de firmas.
 * Mediciones, límites y alternativas descartadas: design_docs/antivirus.md.
 */
const NAME = "estudiora-antivirus";
const ONLY_SIGNATURES: NetworkPolicy = { allow: ["database.clamav.net"] };
const SESSION_MS = 5 * 60_000;
/** Lo que puede tardar un análisis entero. Cabe en la función de 300 s que lo llama. */
const SCAN_MS = 170_000;

/** Lo que se usa de la máquina; los tests ponen una de mentira. */
export type ScanMachine = Pick<Sandbox, "expiresAt" | "extendTimeout" | "updateNetworkPolicy" | "writeFiles"> & {
  runCommand(p: { cmd: string; args: string[]; sudo: boolean; timeoutMs: number; signal?: AbortSignal }): Promise<{ exitCode: number }>;
};

async function openMachine(signal: AbortSignal): Promise<ScanMachine> {
  // Import diferido: ni el worker local ni los tests cargan el SDK.
  const { Sandbox } = await import("@vercel/sandbox");
  return Sandbox.getOrCreate({
    name: NAME,
    image: "vercel/sandbox/ubuntu",
    resources: { vcpus: 2 },
    persistent: true,
    timeout: SESSION_MS,
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 1 },
    networkPolicy: ONLY_SIGNATURES,
    signal,
  });
}

/** true si el archivo está infectado. Lanza si no se pudo analizar: quien llama decide reintentar. */
export async function infectedInCloud(bytes: Uint8Array, open: typeof openMachine = openMachine): Promise<boolean> {
  const signal = AbortSignal.timeout(SCAN_MS);
  const m = await open(signal);
  const left = (m.expiresAt?.getTime() ?? 0) - Date.now();
  if (left < SCAN_MS) await m.extendTimeout(SESSION_MS, { signal });

  const bash = async (script: string, ...args: string[]) =>
    (await m.runCommand({ cmd: "bash", args: ["-c", script, "antivirus", ...args], sudo: true, timeoutMs: SCAN_MS, signal })).exitCode;
  const scan = async () => {
    // Siempre antes de meter el archivo, por si una instalación anterior se cortó con la red abierta.
    await m.updateNetworkPolicy(ONLY_SIGNATURES, { signal });
    const path = `/tmp/${randomUUID()}`;
    await m.writeFiles([{ path, content: bytes, mode: 0o600 }], { signal });
    return bash(SCAN_SCRIPT, path);
  };

  let code = await scan();
  if (code === EXIT.sinInstalar) {
    await m.updateNetworkPolicy("allow-all", { signal });
    await bash(INSTALL_SCRIPT);
    code = await scan();
  }
  if (code === EXIT.limpio) return false;
  if (code === EXIT.infectado) return true;
  throw new Error(`código ${code}`);
}
