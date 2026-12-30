/** Reglas de los recordatorios, sin acceso a datos. */
import { z } from "zod";
import { newToday } from "@/lib/study/pace";

/** Horas que se pueden elegir (hora de Lima). */
export const HOURS = Array.from({ length: 18 }, (_, i) => i + 6);
export const DEFAULT_HOUR = 19;
export const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`;
export const hourSchema = z.int().min(0).max(23);

// La misma lista que el check de la base: el servidor solo envía a servicios de avisos de navegadores.
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
export const endpointSchema = z.string().max(1000).regex(PUSH_HOSTS);
export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}={0,2}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{16,44}={0,2}$/) }),
});

export type Claimed = { owner_id: string; reviews: number; fresh: number; done: number; daily: number };

/** Tarjetas por las que vale la pena avisar. 0 si no toca nada o ya se cumplió la meta de hoy. */
export function cardsToRemind({ reviews, fresh, done, daily }: Omit<Claimed, "owner_id">): number {
  if (done >= daily) return 0;
  return reviews + newToday({ daily, done, reviews, fresh });
}

export type Notice = { title: string; body: string; url: string };

export function reminderNotice(cards: number): Notice {
  return { title: "Te toca repasar", body: cards === 1 ? "1 tarjeta te espera hoy." : `${cards} tarjetas te esperan hoy.`, url: "/estudio" };
}

export const TEST_NOTICE: Notice = { title: "Así te avisará Estudiora", body: "Los recordatorios funcionan en este dispositivo.", url: "/cuenta" };
