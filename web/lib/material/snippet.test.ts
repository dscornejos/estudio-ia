import { describe, expect, it } from "vitest";
import { snippetParts } from "./snippet";

describe("snippetParts", () => {
  it("separa términos resaltados sin depender de « »", () => {
    const r = snippetParts("El «dato» y los \uE000pulmones\uE001 sanos");
    expect(r.snippet).toBe("El «dato» y los pulmones sanos");
    expect(r.snippet_parts).toEqual([
      { text: "El «dato» y los ", hit: false },
      { text: "pulmones", hit: true },
      { text: " sanos", hit: false },
    ]);
  });
});
