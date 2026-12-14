import { describe, expect, it } from "vitest";
import type { Progress, TopicProgress } from "./progress";
import { suggest } from "./suggestions";

const topic = (o: Partial<TopicProgress>): TopicProgress => ({ topic_id: "t1", name: "Cardio", cards: 5, mastered: 0, learning: 5, new: 0, due: 0, card_mastery: 0.2, mock_questions: 0, mock_accuracy: null, domain: 20, ...o });
const prog = (o: Partial<Progress> & { topics?: TopicProgress[] }): Progress => ({ topics: [], upcoming: [], totals: { cards: 10, mastered: 0, due: 0 }, ...o });

describe("suggest", () => {
  it("sin tarjetas, propone generarlas", () => {
    expect(suggest(prog({ totals: { cards: 0, mastered: 0, due: 0 } }), { mocks: 0 })[0].id).toBe("generar");
  });
  it("prioriza el repaso de hoy y marca temas débiles", () => {
    const s = suggest(prog({ totals: { cards: 10, mastered: 0, due: 8 }, topics: [topic({})] }), { mocks: 1 });
    expect(s.map((x) => x.id)).toEqual(["repasar", "debil-t1"]);
  });
  it("sugiere un simulacro si nunca hizo uno", () => {
    const s = suggest(prog({ topics: [topic({ domain: 80 })] }), { mocks: 0 });
    expect(s.some((x) => x.id === "simulacro")).toBe(true);
  });
  it("si va al día, lo dice", () => {
    const s = suggest(prog({ topics: [topic({ domain: 90 })] }), { mocks: 2 });
    expect(s[0].id).toBe("al-dia");
  });
});
