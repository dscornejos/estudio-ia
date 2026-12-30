import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { cardsToRemind, endpointSchema, hourLabel, reminderNotice } from "./rules";
import { runReminders, type Config, type Sender } from "./send";

vi.mock("server-only", () => ({}));

const config: Config = { vapid_public: "p", vapid_private: "s", cron_secret: "x".repeat(64) };

describe("cardsToRemind", () => {
  it("suma los repasos vencidos y las nuevas que caben en la meta", () => {
    expect(cardsToRemind({ reviews: 5, fresh: 100, done: 0, daily: 30 })).toBe(30);
    expect(cardsToRemind({ reviews: 40, fresh: 3, done: 0, daily: 30 })).toBe(40);
  });
  it("no avisa sin nada pendiente ni con la meta cumplida", () => {
    expect(cardsToRemind({ reviews: 0, fresh: 0, done: 0, daily: 30 })).toBe(0);
    expect(cardsToRemind({ reviews: 8, fresh: 4, done: 30, daily: 30 })).toBe(0);
  });
});

describe("direcciones de avisos", () => {
  it.each(["https://web.push.apple.com/QA", "https://fcm.googleapis.com/fcm/send/a", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://db5p.notify.windows.com/w/?token=a"])("acepta %s", (u) => {
    expect(endpointSchema.safeParse(u).success).toBe(true);
  });
  it.each(["http://web.push.apple.com/a", "https://127.0.0.1/a", "https://push.apple.com.mal.test/a", "https://mal.test/https://web.push.apple.com/a", "https://user@web.push.apple.com/a"])("rechaza %s", (u) => {
    expect(endpointSchema.safeParse(u).success).toBe(false);
  });
});

it("textos en singular, plural y horas", () => {
  expect(reminderNotice(1).body).toBe("1 tarjeta te espera hoy.");
  expect(reminderNotice(12).body).toBe("12 tarjetas te esperan hoy.");
  expect([hourLabel(6), hourLabel(12), hourLabel(19)]).toEqual(["6:00 a. m.", "12:00 p. m.", "7:00 p. m."]);
});

it("web-push firma y cifra un aviso para Apple", () => {
  const keys = generateVAPIDKeys();
  const ecdh = createECDH("prime256v1");
  const details = generateRequestDetails(
    { endpoint: "https://web.push.apple.com/a", keys: { p256dh: ecdh.generateKeys("base64url"), auth: randomBytes(16).toString("base64url") } },
    JSON.stringify(reminderNotice(3)),
    { vapidDetails: { subject: "https://estudiora-kappa.vercel.app", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 },
  );
  expect(details.headers).toMatchObject({ "Content-Encoding": "aes128gcm", TTL: 60 });
  expect(String((details.headers as Record<string, string>).Authorization)).toMatch(/^vapid t=/);
});

/** Lo justo del cliente de Supabase que usa runReminders. */
function fakeDb(rows: object[], devices: Record<string, string[]>) {
  const deleted: string[] = [];
  const db = {
    rpc: async () => ({ data: rows, error: null }),
    from: () => ({
      select: () => ({ eq: async (_: string, owner: string) => ({ data: (devices[owner] ?? []).map((endpoint) => ({ endpoint, p256dh: "a", auth: "b" })) }) }),
      delete: () => ({ eq: async (_: string, endpoint: string) => void deleted.push(endpoint) }),
    }),
  };
  return { db: db as unknown as SupabaseClient, deleted };
}

it("avisa a quien tiene tarjetas y olvida los dispositivos que ya no existen", async () => {
  const { db, deleted } = fakeDb(
    [
      { owner_id: "con", reviews: 2, fresh: 0, done: 0, daily: 30 },
      { owner_id: "sin", reviews: 0, fresh: 0, done: 0, daily: 30 },
    ],
    { con: ["e1", "e2", "e3"], sin: ["e4"] },
  );
  const to: string[] = [];
  const send: Sender = async (d) => (to.push(d.endpoint), d.endpoint === "e2" ? "gone" : d.endpoint === "e3" ? "error" : "ok");
  expect(await runReminders(db, config, send)).toEqual({ sent: 1, failed: 2 });
  expect(to).toEqual(["e1", "e2", "e3"]);
  expect(deleted).toEqual(["e2"]);
});

it("la base admite las mismas direcciones que la app", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261230170000_recordatorios.sql", import.meta.url), "utf8");
  expect(sql).toContain("(push\\.apple\\.com|fcm\\.googleapis\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)/");
});
