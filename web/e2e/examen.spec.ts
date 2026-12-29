import { dateIn, db, expect, main, newCourse, review, test } from "./support";

test("camino al examen: poner la fecha, hacer lo de hoy y verlo hecho en todas partes", async ({ page, ana }) => {
  const course = await newCourse(ana);
  const plan = `/estudio/${course.id}/plan`;
  await page.goto(plan);
  await main(page).getByRole("region", { name: "¿Tienes un examen?" }).getByRole("button", { name: /Añadir fecha|Fecha de examen/ }).click();
  await page.getByLabel("Fecha del examen").fill(dateIn(8));
  await page.getByRole("button", { name: "Guardar" }).click();
  const exam = main(page).getByRole("region", { name: "Faltan 8 días para tu examen" });
  await expect(exam).toBeVisible();
  const done = (title: string) => exam.getByRole("link").filter({ hasText: title }).filter({ hasText: "Hecho" });
  await expect(exam.getByRole("link", { name: /Repasa 9 tarjetas/ })).toBeVisible();
  await expect(exam.getByText("Simulacro con tiempo").first()).toBeVisible();

  // El repaso.
  await exam.getByRole("link", { name: /Repasa 9 tarjetas/ }).click();
  await review(page, 9);
  await expect(main(page).getByText("¡Repaso de hoy terminado!")).toBeVisible();

  // Progreso y portada mandan a lo mismo que el camino, no a otro tema.
  await page.goto(plan);
  await expect(done("Tarjetas al día")).toBeVisible();
  const task = exam.getByRole("link").filter({ hasText: "20 min" }).first();
  const href = await task.getAttribute("href");
  const topic = course.topics.find((t) => href!.includes(t.id))!;
  await page.goto(`/estudio/${course.id}/progreso`);
  const next = main(page).getByRole("region", { name: "Qué te conviene hacer ahora" });
  await expect(next.getByText(`Estudia «${topic.name}»`)).toBeVisible();
  await expect(next.getByText("Haz un simulacro")).toHaveCount(0);
  await page.goto("/estudio");
  await expect(main(page).getByRole("link", { name: "Empezar", exact: true })).toHaveAttribute("href", href!);

  // La técnica del camino, de principio a fin.
  await page.getByRole("link", { name: "Empezar", exact: true }).click();
  await page.waitForURL(/tecnicas\/recuerdo-libre/);
  await expect(main(page)).toContainText(topic.name);
  await main(page).getByRole("textbox").fill("La sístole empieza con el cierre de las válvulas y la diástole llena el ventrículo.");
  await main(page).getByRole("button", { name: /^(Terminé|Comparar)/ }).click();
  await main(page).getByRole("button", { name: "Ver mi resultado" }).click();
  await expect.poll(async () => (await db.from("technique_sessions").select("id", { count: "exact", head: true }).eq("course_id", course.id)).count).toBe(1);
  await page.goto(plan);
  await expect(done(topic.name)).toBeVisible();
});

test("camino al examen: el simulacro se empieza desde el camino y queda hecho", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await db.from("courses").update({ exam_date: dateIn(2) }).eq("id", course.id);
  const plan = `/estudio/${course.id}/plan`;
  await page.goto(plan);
  await main(page).getByRole("link", { name: /Simulacro con tiempo/ }).click();
  await page.waitForURL(/simulacro/);
  await main(page).getByRole("button", { name: "Mezcla de todo" }).click();
  await main(page).getByRole("button", { name: "Empezar" }).click();
  await main(page).getByRole("radio").first().check();
  await main(page).getByRole("button", { name: "Enviar respuestas" }).click();
  await main(page).getByRole("button", { name: "Enviar de todos modos" }).click();
  await expect.poll(async () => (await db.from("mock_attempts").select("id", { count: "exact", head: true }).eq("owner_id", ana.id).not("submitted_at", "is", null)).count).toBe(1);
  await page.goto(plan);
  await expect(main(page).getByRole("link").filter({ hasText: "Simulacro con tiempo" }).filter({ hasText: "Hecho" })).toBeVisible();
});

test("después del examen: contar cómo fue y seguir con el curso", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await db.from("courses").update({ exam_date: dateIn(-1) }).eq("id", course.id);
  await page.goto("/estudio");
  await page.getByRole("link", { name: "Contar cómo te fue" }).click();
  await page.waitForURL(/plan/);
  await main(page).getByText("Peor de lo que esperaba").click();
  await main(page).getByLabel("Tu nota").fill("11,5");
  await main(page).getByLabel("Presión arterial").check();
  await main(page).getByRole("button", { name: "Guardar" }).click();
  await expect(main(page).getByText("Te fue peor de lo que esperabas: 11.5 de 20.")).toBeVisible();
  await page.goto(`/estudio/${course.id}/perfil`);
  await expect(main(page).getByText("Presión arterial").first()).toBeVisible();
  await page.goto("/estudio");
  await expect(main(page).getByText("Contar cómo te fue")).toHaveCount(0);
});
