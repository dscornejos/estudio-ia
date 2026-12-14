import type { Grade } from "./types";

export type CardState = { intervalDays: number; ease: number; reps: number };

export const INITIAL_STATE: CardState = { intervalDays: 0, ease: 2.5, reps: 0 };

const MIN_EASE = 1.3;

/** Repetición espaciada tipo SM-2 simplificada: devuelve el nuevo estado y los días hasta el próximo repaso. */
export function schedule(state: CardState, grade: Grade): CardState {
  if (grade === "again") {
    return { intervalDays: 1, ease: Math.max(MIN_EASE, state.ease - 0.2), reps: 0 };
  }
  const ease = Math.max(
    MIN_EASE,
    state.ease + (grade === "easy" ? 0.15 : grade === "hard" ? -0.15 : 0),
  );
  const reps = state.reps + 1;
  let intervalDays: number;
  if (reps === 1) intervalDays = grade === "easy" ? 4 : 1;
  else if (reps === 2) intervalDays = grade === "easy" ? 8 : 3;
  else {
    const factor = grade === "hard" ? 1.2 : grade === "easy" ? ease * 1.3 : ease;
    intervalDays = Math.round(state.intervalDays * factor);
  }
  return { intervalDays: Math.max(1, intervalDays), ease, reps };
}

export function intervalLabel(days: number): string {
  if (days <= 1) return "mañana";
  if (days < 30) return `en ${days} días`;
  const months = Math.round(days / 30);
  return months === 1 ? "en 1 mes" : `en ${months} meses`;
}
