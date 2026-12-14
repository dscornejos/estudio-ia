import { describe, expect, it } from "vitest";
import { sanitize } from "./log";

describe("sanitize (test_logs_have_no_content)", () => {
  it("descarta campos fuera de la lista y oculta correos", () => {
    const out = sanitize({
      event: "login_failed para ana@example.test",
      user_id: "u1",
      email: "ana@example.test",
      content: "MARCADOR-SECRETO del PDF",
      prompt: "texto",
    });
    const text = JSON.stringify(out);
    expect(out).toEqual({ event: "login_failed para [correo]", user_id: "u1" });
    expect(text).not.toContain("ana@example.test");
    expect(text).not.toContain("MARCADOR-SECRETO");
  });
});
