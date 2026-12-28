import { describe, expect, it } from "vitest";
import { nextPacificMidnight } from "./quota";

describe("nextPacificMidnight", () => {
  it("en horario de invierno la medianoche del Pacífico son las 08:00 UTC", () => {
    expect(nextPacificMidnight(new Date("2026-12-28T21:00:00Z")).toISOString()).toBe("2026-12-29T08:00:00.000Z");
    expect(nextPacificMidnight(new Date("2026-12-29T07:59:59Z")).toISOString()).toBe("2026-12-29T08:00:00.000Z");
  });
  it("en horario de verano son las 07:00 UTC", () => {
    expect(nextPacificMidnight(new Date("2026-07-01T12:00:00Z")).toISOString()).toBe("2026-07-02T07:00:00.000Z");
  });
  it("respeta los días de cambio de hora", () => {
    expect(nextPacificMidnight(new Date("2026-11-01T12:00:00Z")).toISOString()).toBe("2026-11-02T08:00:00.000Z");
    expect(nextPacificMidnight(new Date("2026-03-08T12:00:00Z")).toISOString()).toBe("2026-03-09T07:00:00.000Z");
  });
});
