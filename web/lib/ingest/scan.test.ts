import { createServer, type AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { scanBytes, ScannerUnavailable } from "./scan";

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
const enc = (s: string) => new TextEncoder().encode(s);

/** clamd de mentira: lee INSTREAM completo y responde según el contenido. */
function fakeClamd(): Promise<{ port: number; close: () => void; received: () => Buffer }> {
  let got = Buffer.alloc(0);
  const server = createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      const head = "zINSTREAM\0";
      if (!buf.subarray(0, head.length).equals(Buffer.from(head))) return;
      let off = head.length;
      const parts: Buffer[] = [];
      while (off + 4 <= buf.length) {
        const len = buf.readUInt32BE(off);
        if (len === 0) {
          got = Buffer.concat(parts);
          sock.end(got.includes("VIRUS") ? "stream: Fake.Sig FOUND\0" : "stream: OK\0");
          return;
        }
        if (off + 4 + len > buf.length) return;
        parts.push(buf.subarray(off + 4, off + 4 + len));
        off += 4 + len;
      }
    });
  });
  return new Promise((res) =>
    server.listen(0, "127.0.0.1", () =>
      res({ port: (server.address() as AddressInfo).port, close: () => server.close(), received: () => got }),
    ),
  );
}

describe("scanBytes", () => {
  it("detecta EICAR sin antivirus configurado (test_eicar_quarantined)", async () => {
    expect(await scanBytes(enc(`prefijo ${EICAR} sufijo`))).toBe("infected");
    expect(await scanBytes(enc("apuntes normales"))).toBe("clean");
  });

  it("exige antivirus si CLAMAV_REQUIRED", async () => {
    await expect(scanBytes(enc("x"), { required: true })).rejects.toBeInstanceOf(ScannerUnavailable);
  });

  it("habla INSTREAM con clamd y envía el archivo completo", async () => {
    const clamd = await fakeClamd();
    try {
      const big = new Uint8Array(200 * 1024).fill(65);
      expect(await scanBytes(big, { host: "127.0.0.1", port: clamd.port })).toBe("clean");
      expect(clamd.received().length).toBe(big.length);
      expect(await scanBytes(enc("un VIRUS falso"), { host: "127.0.0.1", port: clamd.port })).toBe("infected");
    } finally {
      clamd.close();
    }
  });

  it("antivirus caído → ScannerUnavailable (se reintenta, no se procesa)", async () => {
    await expect(scanBytes(enc("x"), { host: "127.0.0.1", port: 1, timeoutMs: 2000 })).rejects.toBeInstanceOf(ScannerUnavailable);
  });
});
