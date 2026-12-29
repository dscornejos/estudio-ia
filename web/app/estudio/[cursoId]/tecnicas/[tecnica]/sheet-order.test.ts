import { expect, it } from "vitest";
import { orderScore, startOrder } from "./sheet-order";

it("puntúa por parejas: un solo suceso corrido no anula lo demás", () => {
  const when = ["1810", "1821", "1824", "1879"];
  expect(orderScore([0, 1, 2, 3], when)).toBe(1);
  expect(orderScore([3, 2, 1, 0], when)).toBe(0);
  expect(orderScore([3, 0, 1, 2], when)).toBe(0.5);
  expect(orderScore([1, 0, 2], ["1821", "1821", "1824"])).toBe(1);
});

it("no empieza ya ordenado", () => {
  expect(startOrder([0, 1, 2])).toEqual([1, 2, 0]);
  expect(startOrder([2, 0, 1])).toEqual([2, 0, 1]);
});
