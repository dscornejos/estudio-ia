import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/math-text", () => ({ MathText: () => null }));
import { splitCode } from "./rich-text";

describe("splitCode", () => {
  it("separa bloques, código en línea y texto", () => {
    expect(splitCode("¿Qué imprime?\n```python\nprint(1)\n```\ncon `x`")).toEqual([
      { kind: "text", value: "¿Qué imprime?\n" },
      { kind: "block", value: "print(1)" },
      { kind: "text", value: "\ncon " },
      { kind: "inline", value: "x" },
    ]);
  });
});
