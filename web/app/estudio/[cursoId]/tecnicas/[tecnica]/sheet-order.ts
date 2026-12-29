/** Fracción de parejas que quedaron en el orden correcto. Dos sucesos de la misma fecha valen en cualquier orden. */
export function orderScore(order: number[], when: string[]): number {
  let ok = 0;
  let total = 0;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      total++;
      if (order[i] < order[j] || when[order[i]] === when[order[j]]) ok++;
    }
  }
  return total === 0 ? 1 : ok / total;
}

/** Orden inicial del ejercicio: barajado y nunca ya resuelto. */
export function startOrder(shuffled: number[]): number[] {
  return shuffled.every((v, i) => v === i) ? [...shuffled.slice(1), ...shuffled.slice(0, 1)] : shuffled;
}
