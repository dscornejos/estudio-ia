import { describe, expect, it } from "vitest";
import { inlineJobs, isRunnerRequest } from "./inline";

describe("cola dentro de la app", () => {
  it("test_only_with_the_right_secret", () => {
    const secret = "x".repeat(32);
    expect(isRunnerRequest(`Bearer ${secret}`, secret)).toBe(true);
    expect(isRunnerRequest("Bearer otro", secret)).toBe(false);
    expect(isRunnerRequest(null, secret)).toBe(false);
    expect(isRunnerRequest("Bearer ", "")).toBe(false);
    expect(isRunnerRequest("Bearer corto", "corto")).toBe(false);
  });
  it("test_off_by_default", () => {
    expect(inlineJobs({})).toBe(false);
    expect(inlineJobs({ JOBS_RUNNER: "inline" })).toBe(true);
  });
});
