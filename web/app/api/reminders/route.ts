import { connection } from "next/server";
import { z } from "zod";
import { problem } from "@/lib/http/problem";
import { fromDbError, readJson, requireSession } from "@/lib/material/api";
import { createAdminClient } from "@/lib/material/admin";
import { DEFAULT_HOUR, endpointSchema, hourSchema, subscriptionSchema } from "@/lib/reminders/rules";
import { rememberAppUrl, reminderConfig } from "@/lib/reminders/send";

const ROUTE = "/api/reminders";
const invalid = () => problem(422, "Datos inválidos");

/** Estado de los recordatorios: clave pública, hora y si ese dispositivo (?endpoint=) está activado. */
export async function GET(request: Request) {
  await connection();
  const s = await requireSession();
  if (s instanceof Response) return s;
  const endpoint = endpointSchema.safeParse(new URL(request.url).searchParams.get("endpoint"));
  const [config, settings, device] = await Promise.all([
    reminderConfig(createAdminClient()),
    s.supabase.from("reminder_settings").select("hour").maybeSingle(),
    endpoint.success ? s.supabase.from("push_subscriptions").select("id").eq("endpoint", endpoint.data).maybeSingle() : null,
  ]);
  if (settings.error) return fromDbError(settings.error, ROUTE, s.userId);
  return Response.json({ publicKey: config.vapid_public, hour: settings.data?.hour ?? DEFAULT_HOUR, active: !!device?.data });
}

/** Activa los avisos en este dispositivo. */
export async function POST(request: Request) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const parsed = z.object({ subscription: subscriptionSchema, hour: hourSchema }).safeParse(await readJson(request));
  if (!parsed.success) return invalid();
  const { endpoint, keys } = parsed.data.subscription;
  // La hora primero: un dispositivo guardado sin hora elegida no recibiría nada.
  const hour = await s.supabase.rpc("set_reminder_hour", { p_hour: parsed.data.hour });
  if (hour.error) return fromDbError(hour.error, ROUTE, s.userId);
  const saved = await s.supabase.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
  if (saved.error) return fromDbError(saved.error, ROUTE, s.userId);
  await rememberAppUrl(createAdminClient());
  return Response.json({ ok: true }, { status: 201 });
}

/** Cambia la hora (para todos los dispositivos de la cuenta). */
export async function PATCH(request: Request) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const parsed = z.object({ hour: hourSchema }).safeParse(await readJson(request));
  if (!parsed.success) return invalid();
  const { error } = await s.supabase.rpc("set_reminder_hour", { p_hour: parsed.data.hour });
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ ok: true });
}

/** Apaga los avisos de un dispositivo. */
export async function DELETE(request: Request) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const parsed = z.object({ endpoint: endpointSchema }).safeParse(await readJson(request));
  if (!parsed.success) return invalid();
  const { error } = await s.supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  if (error) return fromDbError(error, ROUTE, s.userId);
  return Response.json({ ok: true });
}
