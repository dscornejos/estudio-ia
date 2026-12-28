import { expect, it } from "vitest";
import { swipeResult } from "./swipe";

it("solo cuenta un arrastre horizontal largo", () => {
  expect(swipeResult(120, 10)).toBe("good");
  expect(swipeResult(-120, -10)).toBe("again");
  expect(swipeResult(50, 0)).toBeNull();
  expect(swipeResult(120, 100)).toBeNull();
});
