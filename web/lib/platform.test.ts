import { expect, test } from "vitest";
import { isIos } from "./platform";

const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

test("reconoce un iPad aunque se presente como Mac, y no un Mac", () => {
  expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
  expect(isIos(IPAD, 5)).toBe(true);
  expect(isIos(IPAD, 0)).toBe(false);
  expect(isIos("Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile", 5)).toBe(false);
});
