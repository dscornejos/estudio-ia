import type { Page } from "@playwright/test";
import { db, expect, main, newCourse, test } from "./support";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-de-mentira";

// El navegador sin ventana corriente niega siempre los avisos; este es el Chromium completo.
test.use({ channel: "chromium" });

/** El navegador de pruebas no tiene servicio de avisos: se imita la suscripción; lo demás es real. */
async function fakePushService(page: Page) {
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript((endpoint) => {
    const KEY = "e2e-suscripcion";
    const sub = () => ({
      endpoint: `${endpoint}-${localStorage.getItem(KEY)}`,
      toJSON() {
        return { endpoint: this.endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } };
      },
      unsubscribe: async () => (localStorage.removeItem(KEY), true),
    });
    PushManager.prototype.getSubscription = async () => (localStorage.getItem(KEY) ? (sub() as unknown as PushSubscription) : null);
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem(KEY, localStorage.getItem(KEY) ?? String(Math.random()).slice(2));
      return sub() as unknown as PushSubscription;
    };
  }, ENDPOINT);
}

const devices = async (owner: string) => (await db.from("push_subscriptions").select("endpoint").eq("owner_id", owner)).data?.length;
const hour = async (owner: string) => (await db.from("reminder_settings").select("hour").eq("owner_id", owner).maybeSingle()).data?.hour;

test("recordatorios: activar, cambiar la hora, recibir el aviso y apagar", async ({ page, ana, browserName }) => {
  test.skip(browserName !== "chromium", "Necesita entregar el aviso con las herramientas de Chromium.");
  await newCourse(ana);
  await fakePushService(page);
  await page.goto("/cuenta");
  const content = main(page);
  await content.getByLabel("Hora del aviso (Perú)").selectOption("8");
  await content.getByRole("button", { name: "Activar recordatorios en este dispositivo" }).click();
  await expect(content.getByText("Activados. Te avisaremos a las 8:00 a. m.")).toBeVisible();
  expect(await devices(ana.id)).toBe(1);
  expect(await hour(ana.id)).toBe(8);

  await content.getByLabel("Hora del aviso (Perú)").selectOption("21");
  await expect(content.getByText("Listo: te avisaremos a las 9:00 p. m.")).toBeVisible();
  await page.reload();
  await expect(main(page).getByLabel("Hora del aviso (Perú)")).toHaveValue("21");

  // El aviso, entregado al trabajador real como lo haría el servicio del navegador.
  const cdp = await page.context().newCDPSession(page);
  const registration = new Promise<string>((resolve) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => e.registrations[0] && resolve(e.registrations[0].registrationId)));
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(page.url()).origin, registrationId: await registration, data: JSON.stringify({ title: "Te toca repasar", body: "3 tarjetas te esperan hoy.", url: "/estudio" }) });
  await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title}: ${n.body}`))).toEqual(["Te toca repasar: 3 tarjetas te esperan hoy."]);

  await main(page).getByRole("button", { name: "Apagar en este dispositivo" }).click();
  await expect(main(page).getByRole("button", { name: "Activar recordatorios en este dispositivo" })).toBeVisible();
  expect(await devices(ana.id)).toBe(0);
});

test("recordatorios: cerrar sesión apaga los avisos de ese dispositivo", async ({ page, ana, browserName }) => {
  test.skip(browserName !== "chromium", "Imita el servicio de avisos de Chromium.");
  await fakePushService(page);
  await page.goto("/cuenta");
  await main(page).getByRole("button", { name: "Activar recordatorios en este dispositivo" }).click();
  await expect(main(page).getByRole("button", { name: "Apagar en este dispositivo" })).toBeVisible();
  await main(page).getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL(/\/entrar/);
  expect(await devices(ana.id)).toBe(0);
});
