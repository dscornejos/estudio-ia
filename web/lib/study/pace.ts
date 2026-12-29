/**
 * Ritmo de las tarjetas que nunca se han visto: entran al día solo las que caben en la meta diaria, después
 * de los repasos que vencen. Sin esto, importar un mazo de mil tarjetas pediría repasar mil hoy.
 */
export function newToday(input: { daily: number; done: number; reviews: number; fresh: number }): number {
  return Math.min(input.fresh, Math.max(0, input.daily - input.done - input.reviews));
}
