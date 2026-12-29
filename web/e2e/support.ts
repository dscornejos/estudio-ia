import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { test as base, expect, type Page } from "@playwright/test";

export { expect };

/** Con la clave de servicio de la base local (run.mjs ya comprobó que es local). */
export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export type Account = { id: string; email: string; password: string };

/** Cuenta nueva y vacía. run.mjs borra todas al terminar. */
export async function newAccount(name = "Ana"): Promise<Account> {
  const email = `${name.toLowerCase()}-${randomUUID()}${process.env.E2E_DOMAIN}`;
  const password = `Clave-${randomUUID()}`;
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name, age_confirmed_16: true, terms_version: "2026-12", privacy_version: "2026-12" } });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

export async function signIn(page: Page, a: Account) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(a.email);
  await page.getByLabel("Contraseña").fill(a.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("**/estudio");
}

/** Prueba con una cuenta propia y la sesión ya iniciada. Falla si la página lanza un error de JavaScript. */
export const test = base.extend<{ ana: Account }>({
  ana: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => {
      // WebKit anota como error cualquier petición que corta un cambio de página, aunque la app la capture.
      if (!e.message.endsWith("due to access control checks.")) errors.push(`${page.url()}: ${e.message}`);
    });
    const account = await newAccount();
    await signIn(page, account);
    await provide(account);
    expect(errors).toEqual([]);
  },
});

/** Lo visible: Next conserva en el documento las páginas por las que ya se pasó. */
export const main = (page: Page) => page.locator("main:visible");

async function insert<T>(table: string, rows: object[], columns = "id"): Promise<T[]> {
  const { data, error } = await db.from(table).insert(rows).select(columns);
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as T[];
}

const TOPICS: [string, string[]][] = [
  ["Ciclo cardíaco", ["La sístole ventricular comienza con el cierre de las válvulas auriculoventriculares.", "El segundo ruido cardíaco corresponde al cierre de las válvulas aórtica y pulmonar.", "La diástole aporta la mayor parte del llenado ventricular de forma pasiva."]],
  ["Gasto cardíaco", ["El gasto cardíaco es el producto de la frecuencia cardíaca por el volumen sistólico.", "La precarga depende del retorno venoso y del volumen telediastólico.", "La poscarga representa la resistencia que vence el ventrículo al expulsar sangre."]],
  ["Presión arterial", ["Los barorreceptores del seno carotídeo detectan cambios rápidos de presión.", "La angiotensina dos produce vasoconstricción y estimula la secreción de aldosterona.", "La resistencia periférica total depende sobre todo de las arteriolas."]],
];

/** Texto de cada página del material de prueba; la primera línea es el título. */
export const PAGES = TOPICS.map(([name, lines]) => [name, ...lines]);

export type Course = { id: string; uploadId: string; topics: { id: string; name: string }[]; items: string[] };

/** Curso con material ya procesado, plan, tarjetas y preguntas de tres temas, sin pasar por la IA. */
export async function newCourse(owner: Account, name = "Fisiología"): Promise<Course> {
  const own = { owner_id: owner.id };
  const [course] = await insert<{ id: string }>("courses", [{ ...own, name }]);
  const at = { ...own, course_id: course.id };
  const topics = await insert<{ id: string; name: string }>("topics", TOPICS.map(([n], position) => ({ ...at, name: n, position })), "id, name");
  const [upload] = await insert<{ id: string }>("uploads", [{ ...at, file_name: "Guyton.pdf", object_key: `${owner.id}/${randomUUID()}`, mime: "application/pdf", bytes: 1000, kind: "apuntes", status: "listo", pages: TOPICS.length, text_chars: PAGES.flat().join("\n").length }]);
  await insert("upload_texts", PAGES.map((lines, i) => ({ ...own, upload_id: upload.id, page: i + 1, content: lines.join("\n") })), "page");
  const chunks = await insert<{ id: string }>("chunks", PAGES.map((lines, i) => ({ ...at, upload_id: upload.id, topic_id: topics[i].id, chunk_index: i, page_start: i + 1, page_end: i + 1, content: lines.join("\n") })));
  await insert("study_plans", [{ ...at, subject: "Fisiología cardiovascular", domain: "medicina_salud", level: "universitario", methodology_id: "recuerdo-activo-casos", confidence: 0.9 }]);
  const items = TOPICS.flatMap(([topic, lines], i) =>
    lines.flatMap((quote, n) => {
      const cited = { ...at, topic_id: topics[i].id, origin: "inspirado", source_upload_id: upload.id, source_chunk_id: chunks[i].id, source_page: i + 1, source_quote: quote };
      return [
        { ...cited, type: "flashcard", format: "concepto", body: { front: `${topic}: ¿qué dice la idea ${n + 1}?`, back: quote } },
        { ...cited, type: "mcq", format: "caso_clinico", body: { front: `${topic}, pregunta ${n + 1}: ¿qué es cierto?`, back: quote, options: [quote, "Nada de lo anterior", "Lo contrario", "No se sabe"], solution_steps: [] } },
      ];
    }),
  );
  const saved = await insert<{ id: string }>("study_items", items);
  return { id: course.id, uploadId: upload.id, topics, items: saved.map((x) => x.id) };
}

/** Ejercicios más elaborados: un caso clínico por datos y dos problemas del mismo tipo con pasos. */
export async function addWorkedItems(owner: Account, course: Course) {
  const cited = { owner_id: owner.id, course_id: course.id, topic_id: course.topics[1].id, origin: "inspirado", source_upload_id: course.uploadId, source_page: 2, source_quote: TOPICS[1][1][0] };
  const steps = (fc: number) => ["Escribe la fórmula: $GC = FC \\times VS$.", `Sustituye: $${fc} \\times 70$.`, `Convierte a litros: ${(fc * 70) / 1000} L/min.`];
  await insert("study_items", [
    { ...cited, type: "mcq", format: "caso_clinico", body: { front: "Varón de 45 años traído a emergencias tras un accidente. Está pálido y sudoroso. PA 80/50 mmHg y FC 130 lpm. ¿Cómo estará su gasto cardíaco?", back: "Bajo, por caída de la precarga", options: ["Bajo, por caída de la precarga", "Alto, por taquicardia", "Normal", "Alto, por vasodilatación"], solution_steps: [] } },
    ...[70, 80, 100].map((fc) => ({ ...cited, type: "exercise", format: "calculo", body: { front: `Con FC de ${fc} lpm y volumen sistólico de 70 mL, ¿cuál es el gasto cardíaco?`, back: `${(fc * 70) / 1000} L/min`, solution_steps: steps(fc) } })),
  ]);
}

/** Fecha AAAA-MM-DD, en hora de Lima, a `days` días de hoy. */
export const dateIn = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });

/** Responde «Bien» a `n` tarjetas del repaso abierto. */
export async function review(page: Page, n: number) {
  for (let i = 0; i < n; i++) {
    await main(page).getByRole("button", { name: /Mostrar respuesta/ }).click();
    await main(page).getByRole("button", { name: /^Bien/ }).click();
  }
}
