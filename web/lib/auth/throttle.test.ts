import { describe, expect, it } from "vitest";
import { clientIp, retryMessage, throttleKeys } from "./throttle";

describe("throttleKeys", () => {
  it("produce resúmenes de 64 hex sin la IP ni el correo", () => {
    const k = throttleKeys("s", "1.2.3.4", "Ana@Example.test");
    expect(k.pair).toMatch(/^[0-9a-f]{64}$/);
    expect(k.ip).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(k)).not.toContain("1.2.3.4");
    expect(k).toEqual(throttleKeys("s", "1.2.3.4", "ana@example.test"));
  });
  it("cambia con el secreto, la IP o la cuenta", () => {
    const base = throttleKeys("s", "1.2.3.4", "a@x.test");
    expect(throttleKeys("otro", "1.2.3.4", "a@x.test").pair).not.toBe(base.pair);
    expect(throttleKeys("s", "5.6.7.8", "a@x.test").ip).not.toBe(base.ip);
    expect(throttleKeys("s", "1.2.3.4", "b@x.test").pair).not.toBe(base.pair);
  });
});

describe("clientIp y retryMessage", () => {
  it("toma la primera IP de la cadena", () => {
    expect(clientIp("9.9.9.9, 10.0.0.1", null)).toBe("9.9.9.9");
    expect(clientIp(null, "8.8.8.8")).toBe("8.8.8.8");
  });
  it("redondea a minutos", () => {
    expect(retryMessage(30)).toBe("Demasiados intentos. Vuelve a probar en 1 minuto.");
    expect(retryMessage(600)).toBe("Demasiados intentos. Vuelve a probar en 10 minutos.");
  });
});
