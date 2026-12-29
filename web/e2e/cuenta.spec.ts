import { dateIn, db, expect, main, newAccount, newCourse, signIn, test } from "./support";

test("entrar: un error conserva el correo y nunca la contraseña", async ({ page }) => {
  const ana = await newAccount();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(ana.email);
  await page.getByLabel("Contraseña").fill("mala-clave-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page.getByLabel("Correo")).toHaveValue(ana.email);
  await expect(page.getByLabel("Contraseña")).toHaveValue("");
  await signIn(page, ana);
});

test("cuenta nueva: crear el primer curso, y sin sesión vuelve a la entrada", async ({ page, ana }) => {
  expect(ana.id).toBeTruthy();
  await main(page).getByRole("textbox").first().fill("Cálculo I");
  await main(page).getByRole("button", { name: /Crear/ }).click();
  await page.waitForURL(/\/estudio\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Cálculo I" }).first()).toBeVisible();
  await page.context().clearCookies();
  await page.goto("/estudio");
  await expect(page).toHaveURL(/\/entrar/);
});

test("otra cuenta no ve ni toca nada ajeno", async ({ page, ana, browser }) => {
  const course = await newCourse(ana);
  await db.from("courses").update({ exam_date: dateIn(9) }).eq("id", course.id);
  const beto = await newAccount("Beto");
  const context = await browser.newContext();
  const his = await context.newPage();
  await signIn(his, beto);
  const call = (method: string, url: string, body?: object) =>
    his.evaluate(async ([m, u, b]) => (await fetch(u!, { method: m!, headers: { "content-type": "application/json" }, body: b })).status, [method, url, body && JSON.stringify(body)] as const);
  const c = `/api/courses/${course.id}`;
  const u = `/api/uploads/${course.uploadId}`;
  for (const [method, url, body] of [
    ["GET", `${c}/cards`], ["GET", `${c}/cards/export?format=csv`], ["GET", `${c}/uploads`], ["GET", `${c}/progress`], ["GET", `${c}/diagrams`], ["GET", `${c}/maps`],
    ["POST", `${c}/cards`, { origin: "propio", cards: [{ front: "a", back: "b" }] }],
    ["POST", `${c}/cards/bulk`, { ids: [course.items[0]], action: "borrar" }],
    ["PATCH", c, { exam_date: null }],
    ["PATCH", `/api/study-items/${course.items[0]}`, { front: "x", back: "y", topic_id: null, tags: [] }],
    ["GET", `${u}/text?page=1`], ["GET", `${u}/highlights`], ["GET", `${u}/download`], ["DELETE", u], ["DELETE", c],
  ] as [string, string, object?][]) expect(await call(method, url, body), `${method} ${url}`).toBe(404);
  // Las respuestas de Ana tampoco se pueden enviar con la sesión de Beto.
  expect(await call("GET", `/api/offline?user_id=${ana.id}`)).toBe(409);
  for (const s of ["plan", "flashcards", "progreso", `archivos/${course.uploadId}`]) {
    await his.goto(`/estudio/${course.id}/${s}`);
    await expect(main(his)).not.toContainText("Fisiología");
  }
  await context.close();
  await page.goto(`/estudio/${course.id}/plan`);
  // En el teléfono la cuenta regresiva es el botón de la fecha.
  await expect(page.getByText(/Faltan 9 días para tu examen|Examen en 9 días/).filter({ visible: true }).first()).toBeVisible();
});
