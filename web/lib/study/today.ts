/** "Qué toca hoy": actividad (racha y meta diaria) y el siguiente paso. Reglas puras, sin acceso a datos. */

const TZ = "America/Lima";
const DAY = 86_400_000;

/** AAAA-MM-DD en hora de Lima. */
export function dayKey(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: TZ });
}

/** Medianoche de hoy en Lima (UTC-5 todo el año), en ISO. */
export const dayStart = (now = new Date()) => `${dayKey(now)}T05:00:00.000Z`;

export type Activity = {
  /** Tarjetas distintas repasadas hoy. */
  today: number;
  /** Días seguidos con al menos un repaso. Si hoy aún no hay, cuenta hasta ayer: el día no ha terminado. */
  streak: number;
  /** Los últimos 7 días, del más antiguo a hoy. */
  week: { key: string; initial: string; active: boolean; count: number }[];
};

const INITIALS = ["D", "L", "M", "X", "J", "V", "S"];

/** Un día de Lima (AAAA-MM-DD) y cuántas tarjetas distintas se repasaron. Función review_days() de la base. */
export type ReviewDay = { day: string; cards: number };

export function activity(days: ReviewDay[], now = new Date()): Activity {
  const byDay = new Map(days.map((d) => [d.day, d.cards]));
  // Perú no tiene horario de verano: restar 24 h siempre cambia de día.
  const key = (back: number) => dayKey(new Date(now.getTime() - back * DAY));
  let streak = 0;
  for (let back = byDay.has(key(0)) ? 0 : 1; byDay.has(key(back)); back++) streak++;
  const week = Array.from({ length: 7 }, (_, i) => {
    const k = key(6 - i);
    return { key: k, initial: INITIALS[new Date(`${k}T12:00:00Z`).getUTCDay()], active: byDay.has(k), count: byDay.get(k) ?? 0 };
  });
  return { today: byDay.get(key(0)) ?? 0, streak, week };
}

/** Meta del día: el tamaño de sesión elegido, o menos si no hay tanto pendiente. 0 si no toca nada. */
export function dailyGoal(dailyCards: number, done: number, due: number): number {
  return Math.min(dailyCards, done + due);
}

export type TodayCourse = {
  id: string;
  name: string;
  /** Para hoy: repasos vencidos y las nuevas que caben en la meta. */
  due: number;
  /** Nuevas que entran otro día. */
  waiting: number;
  cards: number;
  materials: number;
  /** Sin ningún archivo listo: qué pasa con lo que ya subió. */
  upload?: "leyendo" | "fallido";
  /** Días hasta el examen; null si no hay fecha o ya pasó. */
  examDays: number | null;
};

export type TodayAction = {
  courseId: string;
  title: string;
  why: string;
  href: string;
  cta: string;
  /** Un segundo paso, después del principal. */
  next?: { label: string; href: string };
};

const byExam = (a: TodayCourse, b: TodayCourse) => (a.examDays ?? Infinity) - (b.examDays ?? Infinity);
const cardsWord = (n: number) => (n === 1 ? "tarjeta" : "tarjetas");

/**
 * Un solo siguiente paso entre todos los cursos: primero repasar lo vencido (examen más cercano, luego
 * más pendientes); si no hay, completar un curso a medias; si no, practicar el del examen más cercano.
 * Los cursos llegan ordenados del más nuevo al más antiguo.
 */
export function pickToday(courses: TodayCourse[]): TodayAction | null {
  if (courses.length === 0) return null;
  const due = courses.filter((c) => c.due > 0).sort((a, b) => byExam(a, b) || b.due - a.due)[0];
  if (due) {
    return { courseId: due.id, title: `Repasa ${due.due} ${cardsWord(due.due)} de ${due.name}`, why: "Repasar justo cuando estás por olvidar es lo que más fija la memoria.", href: `/estudio/${due.id}/flashcards`, cta: "Empezar repaso" };
  }
  const pending = [...courses].sort(byExam).find((c) => c.cards === 0);
  if (pending) {
    const material = `/estudio/${pending.id}/material`;
    if (pending.materials === 0 && pending.upload === "leyendo") {
      const next = pending.examDays === null ? { label: "poner la fecha de tu examen", href: `/estudio/${pending.id}/plan` } : undefined;
      return { courseId: pending.id, title: `Estamos leyendo tu material de ${pending.name}`, why: "Suele tardar unos minutos. No hace falta que esperes aquí.", href: material, cta: "Ver cómo va", next };
    }
    if (pending.materials === 0 && pending.upload === "fallido") {
      return { courseId: pending.id, title: `No pudimos usar tu archivo de ${pending.name}`, why: "En Material verás el motivo y puedes subir otro.", href: material, cta: "Ver mi material" };
    }
    return pending.materials === 0
      ? { courseId: pending.id, title: `Sube material de ${pending.name}`, why: "Todo lo que generamos sale de tus apuntes, libros y exámenes.", href: material, cta: "Subir material" }
      : { courseId: pending.id, title: `Crea las flashcards de ${pending.name}`, why: "Recordar sin mirar funciona mejor que releer.", href: `/estudio/${pending.id}/flashcards`, cta: "Crear flashcards" };
  }
  const ahead = [...courses].sort(byExam).find((c) => c.waiting > 0);
  if (ahead) {
    return { courseId: ahead.id, title: `Vas al día. ¿Adelantas ${ahead.name}?`, why: `Quedan ${ahead.waiting} ${ahead.waiting === 1 ? "tarjeta nueva que entrará" : "tarjetas nuevas que irán entrando"} en los próximos días.`, href: `/estudio/${ahead.id}/flashcards`, cta: "Ver nuevas" };
  }
  const next = [...courses].sort(byExam)[0];
  return { courseId: next.id, title: `Vas al día. ¿Practicamos ${next.name}?`, why: "La práctica extra no cambia tu calendario de repasos.", href: `/estudio/${next.id}/flashcards?practica=1`, cta: "Practicar" };
}
