import { addWorkedItems, db, expect, main, newCourse, test, type Account, type Course } from "./support";

const PROBLEMS = [
  { front: "Resuelve $x^2 - x - 6 = 0$.", back: "$x = 3$ y $x = -2$", steps: ["Busca dos números que multiplicados den $-6$ y sumados $-1$.", "Factoriza: $(x-3)(x+2) = 0$.", "Iguala cada factor a cero."] },
  { front: "Integra: $$\\int \\left(3x^2 + 2x + \\frac{1}{x} + e^{x} + \\sin x + \\cos x + \\frac{1}{1+x^2} + \\sqrt{x}\\right) dx$$ y luego deriva para comprobar.", back: "$x^3 + x^2 + \\ln|x| + e^x - \\cos x + \\sin x + \\arctan x + \\frac{2}{3}x^{3/2} + C$", steps: ["Integra término a término.", "Suma la constante."] },
  { front: "Un auto recorre $100\\ \\text{m}$ en $5\\ \\text{s}$. ¿Cuál es su rapidez?", back: "20 m/s", steps: ["Divide distancia entre tiempo.", "$v = \\frac{100}{5}$"] },
  { front: "¿Por qué la función $\\frac{1}{x}$ no es continua en 0?", back: "Porque no está definida en $x = 0$", steps: ["Recuerda la definición.", "Evalúa en 0."] },
];

async function addMath(owner: Account, course: Course) {
  const { error } = await db.from("study_items").insert(PROBLEMS.map((p) => ({ owner_id: owner.id, course_id: course.id, topic_id: course.topics[0].id, origin: "inspirado", source_upload_id: course.uploadId, source_page: 1, source_quote: "x", type: "exercise", format: "problema", body: { front: p.front, back: p.back, solution_steps: p.steps } })));
  if (error) throw error;
}

test("matemática en el celular: escribir, comprobar y revisar el desarrollo", async ({ page, ana }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const course = await newCourse(ana, "Álgebra");
  await addMath(ana, course);
  await page.goto(`/estudio/${course.id}/ejercicios?tema=${course.topics[0].id}`);
  const cards = main(page).locator("li").filter({ has: page.getByRole("heading", { name: /^Ejercicio/ }) });
  const quad = cards.filter({ hasText: "Resuelve" });

  await quad.getByLabel("Tu resultado", { exact: true }).fill("3");
  await quad.getByRole("button", { name: /^Comprobar/ }).click();
  await expect(quad.getByText(/Falta algo más/)).toBeVisible();

  await quad.getByRole("button", { name: "Escribir mi desarrollo" }).click();
  await quad.getByLabel(/Tu desarrollo/).fill("x^2 - x - 6 = 0\n(x-3)(x+3) = 0\nx = 3");
  await quad.getByRole("button", { name: "Revisar mis pasos" }).click();
  await expect(quad.getByText(/línea 2 no tiene las mismas soluciones/)).toBeVisible();
  if (process.env.E2E_SHOTS) await quad.screenshot({ path: `${process.env.E2E_SHOTS}/desarrollo-celular.png` });

  const result = quad.getByLabel("Tu resultado", { exact: true });
  await result.fill("3, ");
  await quad.getByRole("group", { name: "Símbolos para tu resultado" }).getByRole("button", { name: "Raíz cuadrada" }).click();
  await expect(result).toHaveValue("3, √()");
  await expect(result).toBeFocused();
  await result.fill("-2, 3");
  await result.press("Enter");
  await expect(quad.getByText("¡Correcto!")).toBeVisible();
  await expect(quad.getByText(/Lo anotamos como «Me salió»/)).toBeVisible();
  const scores = async () => (await db.from("practice_answers").select("score").eq("owner_id", ana.id)).data;
  await expect.poll(scores).toMatchObject([{ score: 1 }]);

  // Unidades: la misma rapidez en km/h vale; sin unidad, casi.
  const speed = cards.filter({ hasText: "rapidez" });
  await speed.getByLabel("Tu resultado", { exact: true }).fill("20");
  await speed.getByRole("button", { name: /^Comprobar/ }).click();
  await expect(speed.getByText(/Falta la unidad/)).toBeVisible();
  await speed.getByLabel("Tu resultado", { exact: true }).fill("72 km/h");
  await speed.getByRole("button", { name: /^Comprobar/ }).click();
  await expect(speed.getByText("¡Correcto!")).toBeVisible();

  // Una respuesta en palabras sigue como antes, y una fórmula larga no ensancha la página.
  const why = cards.filter({ hasText: "continua en 0" });
  await expect(why.getByPlaceholder(/Escribe aquí tu intento/)).toBeVisible();
  await expect(why.getByRole("button", { name: /^Comprobar/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const long = cards.filter({ hasText: "Integra" });
  await long.getByRole("button", { name: "Ver solución" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/ejercicios-celular.png`, fullPage: true });
});

test("simulacro: los resultados se corrigen solos al entregar", async ({ page, ana }) => {
  const course = await newCourse(ana);
  await addWorkedItems(ana, course);
  const { data } = await db.from("study_items").select("id, body").eq("course_id", course.id).eq("type", "exercise");
  const { data: mock, error } = await db.from("mock_exams").insert({ owner_id: ana.id, course_id: course.id, title: "Cálculo", time_limit_min: 30, blueprint: {} }).select("id").single();
  if (error) throw error;
  const q = await db.from("mock_questions").insert(data!.map((x, position) => ({ mock_exam_id: mock.id, owner_id: ana.id, study_item_id: x.id, position: position + 1, points: 1 })));
  if (q.error) throw q.error;
  await page.goto(`/estudio/${course.id}/simulacro?id=${mock.id}`);
  await main(page).getByRole("button", { name: "Empezar" }).click();
  const answers = main(page).getByRole("textbox");
  await expect(answers).toHaveCount(3);
  for (let i = 0; i < 2; i++) await answers.nth(i).fill(i === 0 ? `GC = FC * VS\n${(data!.find((x) => x)!.body as { back: string }).back}` : "1 L/min");
  await main(page).getByRole("button", { name: "Enviar respuestas" }).click();
  await main(page).getByRole("button", { name: "Enviar de todos modos" }).click();
  await expect(main(page).getByText("Tu resultado coincide")).toHaveCount(1);
  await expect.poll(async () => (await db.from("practice_answers").select("score").eq("owner_id", ana.id).order("id")).data).toEqual([{ score: 1 }, { score: 0 }]);
  await expect(main(page).getByText("Tu resultado no coincide")).toHaveCount(1);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/simulacro.png`, fullPage: true });
});
