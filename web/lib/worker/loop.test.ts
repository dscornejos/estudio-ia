import { describe, expect, it, vi } from "vitest";
import { workLoop } from "./loop";

type J = { id: string };
function setup(claims: (J | null | Error)[], run: (j: J) => Promise<void>, running = new Set<string>()) {
  const errors: string[] = [];
  let i = 0;
  return {
    errors,
    running,
    done: workLoop<J>({
      claim: async () => {
        const c = claims[i++] ?? null;
        if (c instanceof Error) throw c;
        return c;
      },
      run,
      heartbeat: async () => {},
      stopping: () => i >= claims.length,
      onError: (event) => errors.push(event),
      running,
      idleMs: 0,
    }),
  };
}

describe("workLoop", () => {
  it("un trabajo que lanza o una base caída no detienen el worker", async () => {
    const ran: string[] = [];
    const s = setup([{ id: "a" }, new Error("db"), null, { id: "b" }], async (j) => {
      ran.push(j.id);
      if (j.id === "a") throw new Error("boom");
    });
    await s.done;
    expect(ran).toEqual(["a", "b"]);
    expect(s.errors).toEqual(["job_crashed", "claim_failed"]);
  });

  it("no ejecuta dos veces un trabajo que ya está corriendo (p. ej. tras suspender la laptop)", async () => {
    const run = vi.fn(async () => {});
    await setup([{ id: "a" }], run, new Set(["a"])).done;
    expect(run).not.toHaveBeenCalled();
  });

  it("da latidos mientras el trabajo corre y deja de darlos al terminar", async () => {
    vi.useFakeTimers();
    const heartbeat = vi.fn(async () => {});
    let calls = 0;
    const p = workLoop<J>({
      claim: async () => (calls++ === 0 ? { id: "a" } : null),
      run: () => new Promise((r) => setTimeout(r, 150_000)),
      heartbeat,
      stopping: () => calls > 0,
      onError: () => {},
      running: new Set(),
      idleMs: 0,
    });
    await vi.advanceTimersByTimeAsync(150_000);
    await p;
    expect(heartbeat).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(heartbeat).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
