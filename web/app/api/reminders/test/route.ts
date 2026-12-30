import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, readJson, requireSession } from "@/lib/material/api";
import { createAdminClient } from "@/lib/material/admin";
import { endpointSchema, TEST_NOTICE } from "@/lib/reminders/rules";
import { reminderConfig, webPush, type Device } from "@/lib/reminders/send";

const ROUTE = "/api/reminders/test";

/** Envía un aviso de prueba a un dispositivo propio. */
export async function POST(request: Request) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const parsed = z.object({ endpoint: endpointSchema }).safeParse(await readJson(request));
  if (!parsed.success) return problem(422, "Datos inválidos");
  const { data: device, error } = await s.supabase.from("push_subscriptions").select("endpoint, p256dh, auth").eq("endpoint", parsed.data.endpoint).maybeSingle();
  if (error) return fromDbError(error, ROUTE, s.userId);
  if (!device) return problem(404, "No encontrado");
  const slot = await s.supabase.rpc("take_reminder_test");
  if (slot.error) return fromDbError(slot.error, ROUTE, s.userId);
  if (!slot.data) return problem(429, "Espera un momento antes de pedir otro aviso");
  const result = await webPush(device as Device, TEST_NOTICE, await reminderConfig(createAdminClient()));
  return result === "ok" ? Response.json({ ok: true }) : problem(502, "El servicio de avisos no aceptó el envío");
}
