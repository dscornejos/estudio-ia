import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, parsePrefs } from "./prefs";

describe("parsePrefs", () => {
  it("devuelve los valores por defecto sin datos o con basura", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{no es json")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(JSON.stringify({ sessionSize: 7, showSource: "sí" }))).toEqual(DEFAULT_PREFS);
  });
  it("respeta valores válidos", () => {
    expect(parsePrefs(JSON.stringify({ sessionSize: 0, showSource: false, largeText: true }))).toEqual({ sessionSize: 0, showSource: false, largeText: true });
  });
});
