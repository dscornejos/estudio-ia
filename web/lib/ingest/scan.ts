import { createConnection } from "node:net";
import { infectedInCloud } from "./scan-cloud";

/**
 * Análisis antimalware antes de procesar (REQ-014).
 * - Siempre: firma de prueba EICAR (sirve para el test de extremo a extremo de la cuarentena).
 * - Con CLAMAV_HOST: antivirus ClamAV (clamd) por el protocolo INSTREAM. En producción debe estar
 *   configurado; con CLAMAV_REQUIRED=true, su ausencia es un error de configuración y el trabajo se
 *   reintenta en vez de procesar sin análisis. clamd debe tener `StreamMaxLength` ≥ el límite por archivo (50M hoy, 100M en Pro) (por defecto
 *   25 MB): si no, los archivos grandes responden "size limit exceeded" y acaban en retry_exhausted.
 * - Con ANTIVIRUS=vercel-sandbox (la app en la nube): ClamAV en una máquina aislada (scan-cloud.ts). Si falla,
 *   tampoco se procesa sin análisis: se reintenta.
 */
export type ScanVerdict = "clean" | "infected";
export type ScanConfig = { host?: string; port?: number; required?: boolean; timeoutMs?: number; cloud?: boolean };

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export class ScannerUnavailable extends Error {
  readonly code = "scanner_unavailable";
}

export function scanConfigFromEnv(env: Record<string, string | undefined> = process.env): ScanConfig {
  return {
    host: env.CLAMAV_HOST || undefined,
    port: env.CLAMAV_PORT ? Number(env.CLAMAV_PORT) : 3310,
    required: env.CLAMAV_REQUIRED === "true",
    cloud: env.ANTIVIRUS === "vercel-sandbox",
  };
}

export function containsEicar(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(EICAR, 0, "latin1");
}

export async function scanBytes(bytes: Uint8Array, config: ScanConfig = {}): Promise<ScanVerdict> {
  if (containsEicar(bytes)) return "infected";
  if (config.cloud) {
    try {
      return (await infectedInCloud(bytes)) ? "infected" : "clean";
    } catch {
      throw new ScannerUnavailable("antivirus no disponible"); // sin detalles: el error del proveedor puede traerlos
    }
  }
  if (!config.host) {
    if (config.required) throw new ScannerUnavailable("antivirus no configurado");
    return "clean";
  }
  return clamdInstream(bytes, config.host, config.port ?? 3310, config.timeoutMs ?? 60_000);
}

/** Protocolo INSTREAM de clamd: "zINSTREAM\0", trozos [len u32 BE][datos], fin con len 0. */
export function clamdInstream(bytes: Uint8Array, host: string, port: number, timeoutMs: number): Promise<ScanVerdict> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let reply = "";
    const fail = () => {
      socket.destroy();
      reject(new ScannerUnavailable("antivirus no disponible"));
    };
    socket.setTimeout(timeoutMs, fail);
    socket.on("error", fail);
    socket.on("data", (d) => (reply += d.toString("latin1")));
    socket.on("end", () => {
      // Respuesta: "stream: OK" o "stream: <firma> FOUND". Nunca se registra la respuesta.
      if (/\bOK\0?\s*$/.test(reply)) resolve("clean");
      else if (/FOUND\0?\s*$/.test(reply)) resolve("infected");
      else if (/size limit exceeded/i.test(reply)) reject(new ScannerUnavailable("StreamMaxLength de clamd menor que el límite por archivo"));
      else reject(new ScannerUnavailable("respuesta del antivirus no reconocida"));
    });
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      const CHUNK = 64 * 1024;
      for (let off = 0; off < bytes.byteLength; off += CHUNK) {
        const part = bytes.subarray(off, Math.min(off + CHUNK, bytes.byteLength));
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.byteLength);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
