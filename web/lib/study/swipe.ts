/** Gesto horizontal sobre la tarjeta: cuánto hay que arrastrar y en qué sentido califica. */
export const SWIPE_PX = 80;

export function swipeResult(dx: number, dy: number): "again" | "good" | null {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? "again" : "good";
}
