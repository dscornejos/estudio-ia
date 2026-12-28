import { afterEach, describe, expect, it, vi } from "vitest";
import { completeUpload } from "./api";

const problem = (status: number) => new Response(JSON.stringify({ title: "x" }), { status });
afterEach(() => vi.unstubAllGlobals());

describe("completeUpload", () => {
  it("si se corta la conexión reintenta, y un 409 posterior cuenta como recibido", async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError("red")).mockResolvedValueOnce(problem(409));
    vi.stubGlobal("fetch", f);
    await completeUpload("u1", [0, 0]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("un rechazo real no se reintenta; un fallo persistente termina en error", async () => {
    const gone = vi.fn().mockResolvedValue(problem(410));
    vi.stubGlobal("fetch", gone);
    await expect(completeUpload("u1", [0, 0])).rejects.toThrow();
    expect(gone).toHaveBeenCalledTimes(1);
    const down = vi.fn().mockImplementation(async () => problem(503));
    vi.stubGlobal("fetch", down);
    await expect(completeUpload("u1", [0, 0])).rejects.toThrow();
    expect(down).toHaveBeenCalledTimes(3);
  });
});
