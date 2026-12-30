import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { cardsToRemind, reminderNotice, type Claimed, type Notice } from "./rules";

export type Config = { vapid_public: string; vapid_private: string; cron_secret: string };
export type Device = { endpoint: string; p256dh: string; auth: string };
export type Sent = "ok" | "gone" | "error";
export type Sender = (device: Device, notice: Notice, config: Config) => Promise<Sent>;

const readConfig = async (admin: SupabaseClient) => {
  const { data, error } = await admin.from("reminder_config").select("vapid_public, vapid_private, cron_secret").maybeSingle();
  if (error || !data) throw new Error("recordatorios sin configuración");
  return data as Config;
};

/** La primera vez crea las claves de los avisos. Con `is null`, dos llamadas a la vez no se pisan. */
export async function reminderConfig(admin: SupabaseClient): Promise<Config> {
  const config = await readConfig(admin);
  if (config.vapid_public) return config;
  const keys = generateVAPIDKeys();
  const { error } = await admin.from("reminder_config").update({ vapid_public: keys.publicKey, vapid_private: keys.privateKey }).is("vapid_public", null);
  if (error) throw new Error("no se pudieron crear las claves de los avisos");
  return readConfig(admin);
}

/** El reloj de la base llama a esta dirección. Solo se guarda la publicada (https), nunca la de una laptop. */
export async function rememberAppUrl(admin: SupabaseClient, siteUrl = process.env.SITE_URL): Promise<void> {
  if (!siteUrl?.startsWith("https://")) return;
  await admin.from("reminder_config").update({ app_url: new URL(siteUrl).origin }).eq("id", true);
}

export const webPush: Sender = async (device, notice, config) => {
  const site = process.env.SITE_URL;
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(notice),
      {
        // Apple exige un contacto válido (https: o mailto:).
        vapidDetails: { subject: site?.startsWith("https://") ? site : "https://estudiora-kappa.vercel.app", publicKey: config.vapid_public, privateKey: config.vapid_private },
        TTL: 12 * 3600,
        timeout: 10_000,
      },
    );
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "gone" : "error";
  }
};

/** Atiende a quienes les toca. Devuelve cuántos avisos salieron y cuántos fallaron. */
export async function runReminders(admin: SupabaseClient, config: Config, send: Sender = webPush): Promise<{ sent: number; failed: number }> {
  const { data, error } = await admin.rpc("claim_reminders");
  if (error) throw new Error("no se pudo leer a quién avisar");
  const total = { sent: 0, failed: 0 };
  for (const row of (data ?? []) as Claimed[]) {
    const cards = cardsToRemind(row);
    if (cards === 0) continue;
    const { data: devices } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("owner_id", row.owner_id);
    for (const device of (devices ?? []) as Device[]) {
      const result = await send(device, reminderNotice(cards), config);
      // El navegador ya no quiere avisos ahí: se olvida el dispositivo.
      if (result === "gone") await admin.from("push_subscriptions").delete().eq("endpoint", device.endpoint);
      total[result === "ok" ? "sent" : "failed"]++;
    }
  }
  return total;
}
