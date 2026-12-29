import { describe, expect, it, vi } from "vitest";
import { scanBytes, scanConfigFromEnv, ScannerUnavailable } from "./scan";
import { infectedInCloud, type ScanMachine } from "./scan-cloud";
import { EXIT, INSTALL_SCRIPT, SCAN_SCRIPT } from "./scan-cloud.sh";

vi.mock("@vercel/sandbox", () => ({ Sandbox: { getOrCreate: async () => Promise.reject(new Error("402 con detalles del proveedor")) } }));

/** Máquina de mentira: apunta cada paso y contesta los códigos de salida dados, en orden. */
function machine(codes: number[], minutesLeft = 5) {
  const steps: string[] = [];
  const m: ScanMachine = {
    expiresAt: new Date(Date.now() + minutesLeft * 60_000),
    extendTimeout: async () => void steps.push("extender"),
    updateNetworkPolicy: async (p) => (steps.push(p === "allow-all" ? "red abierta" : `red ${JSON.stringify(p)}`), p),
    writeFiles: async (f) => void steps.push(`escribir ${f.length}`),
    runCommand: async ({ args }) => {
      steps.push(args[1] === INSTALL_SCRIPT ? "instalar" : args[1] === SCAN_SCRIPT ? "analizar" : "?");
      return { exitCode: args[1] === INSTALL_SCRIPT ? 0 : codes.shift()! };
    },
  };
  return { steps, open: async () => m };
}
const CLOSED = 'red {"allow":["database.clamav.net"]}';
const bytes = new Uint8Array([1, 2, 3]);

describe("infectedInCloud", () => {
  it("cierra la red antes de meter el archivo y distingue limpio de infectado", async () => {
    const a = machine([EXIT.limpio]);
    expect(await infectedInCloud(bytes, a.open)).toBe(false);
    expect(a.steps).toEqual([CLOSED, "escribir 1", "analizar"]);
    expect(await infectedInCloud(bytes, machine([EXIT.infectado]).open)).toBe(true);
  });

  it("la primera vez instala con la red abierta y la vuelve a cerrar antes de analizar", async () => {
    const a = machine([EXIT.sinInstalar, EXIT.limpio]);
    expect(await infectedInCloud(bytes, a.open)).toBe(false);
    expect(a.steps).toEqual([CLOSED, "escribir 1", "analizar", "red abierta", "instalar", CLOSED, "escribir 1", "analizar"]);
  });

  it.each([0, 1, 2, 74, 75, 127, 137])("el código %i no se toma por limpio ni por infectado", async (code) => {
    await expect(infectedInCloud(bytes, machine([code]).open)).rejects.toThrow();
  });

  it("si la instalación no sale, falla en vez de repetir sin fin", async () => {
    await expect(infectedInCloud(bytes, machine([EXIT.sinInstalar, EXIT.sinInstalar]).open)).rejects.toThrow();
  });

  it("alarga la sesión cuando le queda poco", async () => {
    const a = machine([EXIT.limpio], 1);
    await infectedInCloud(bytes, a.open);
    expect(a.steps[0]).toBe("extender");
  });
});

describe("scanBytes en la nube", () => {
  it("solo se activa con la variable", () => {
    expect(scanConfigFromEnv({}).cloud).toBe(false);
    expect(scanConfigFromEnv({ ANTIVIRUS: "vercel-sandbox" }).cloud).toBe(true);
  });

  it("si la máquina no está disponible no deja pasar el archivo ni cuenta por qué", async () => {
    const err = await scanBytes(bytes, { cloud: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScannerUnavailable);
    expect((err as Error).message).toBe("antivirus no disponible");
  });
});
