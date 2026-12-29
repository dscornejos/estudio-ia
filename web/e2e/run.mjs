/**
 * Pruebas de recorrido en el navegador, solo en esta computadora:  npm run e2e
 * Compila la app, la arranca aparte (puerto 3210) con el worker y un Gemini de mentira, y corre e2e/*.spec.ts.
 * No gasta IA ni minutos de GitHub Actions. Se niega a correr contra una base que no sea la local.
 *
 *   npm run e2e -- --sin-compilar        usa la última compilación
 *   npm run e2e -- examen --headed       el resto de opciones van a Playwright
 */
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const APP = 3210;
const GEMINI = 9210;
const URL_APP = `http://127.0.0.1:${APP}`;
const TEST_DOMAIN = "@e2e.estudiora.test";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}
const must = ({ data, error }, what) => {
  if (error) throw new Stop(`No se pudo ${what}: ${error.message}`);
  return data;
};

const args = process.argv.slice(2);
const noBuild = args.includes("--sin-compilar");
const rest = args.filter((a) => a !== "--sin-compilar");
const running = [];
let db;

function start(name, file, params, env) {
  const child = spawn(process.execPath, [file, ...params], { cwd: web, env, stdio: ["ignore", "pipe", "pipe"] });
  const out = createWriteStream(join(web, "e2e/.salida", `${name}.log`));
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  running.push(child);
}

/** Cuentas que dejó esta corrida o una anterior interrumpida, con sus archivos. */
async function clean() {
  const { users } = must(await db.auth.admin.listUsers({ perPage: 1000 }), "leer las cuentas de prueba");
  for (const u of users.filter((x) => x.email?.endsWith(TEST_DOMAIN))) {
    for (const [table, bucket] of [["uploads", "material"], ["uploads", "material-staging"], ["diagrams", "laminas"]]) {
      const keys = (must(await db.from(table).select("object_key").eq("owner_id", u.id), "leer los archivos de prueba") ?? []).map((r) => r.object_key);
      if (keys.length > 0) await db.storage.from(bucket).remove(keys);
    }
    must(await db.auth.admin.deleteUser(u.id), "borrar una cuenta de prueba");
  }
}

/**
 * El worker de prueba toma cualquier trabajo de la base: con trabajos reales en cola los respondería el
 * Gemini de mentira. Y un worker real abierto gastaría la cuota de Gemini en los de prueba.
 */
async function checkQueues() {
  const jobs = await db.from("jobs").select("id", { count: "exact", head: true }).in("status", ["pendiente", "en_curso"]);
  const asks = await db.from("tutor_messages").select("id", { count: "exact", head: true }).in("status", ["pendiente", "en_curso"]);
  must(jobs, "leer la cola");
  must(asks, "leer la cola del tutor");
  if ((jobs.count ?? 0) + (asks.count ?? 0) > 0) throw new Stop("Hay generaciones o preguntas al tutor esperando en tu base local. Deja que terminen (npm run worker) y vuelve a intentarlo.");

  const { user } = must(await db.auth.admin.createUser({ email: `cola-${Date.now()}${TEST_DOMAIN}`, password: crypto.randomUUID(), email_confirm: true, user_metadata: { display_name: "Cola", age_confirmed_16: true, terms_version: "2026-12", privacy_version: "2026-12" } }), "crear la cuenta de prueba");
  const course = must(await db.from("courses").insert({ owner_id: user.id, name: "Cola" }).select("id").single(), "crear el curso de prueba");
  const upload = must(await db.from("uploads").insert({ owner_id: user.id, course_id: course.id, file_name: "nada.pdf", object_key: `${user.id}/nada`, bytes: 1, kind: "apuntes", status: "recibido" }).select("id").single(), "crear el archivo de prueba");
  const job = must(await db.from("jobs").insert({ owner_id: user.id, kind: "ingest", upload_id: upload.id }).select("id").single(), "crear el trabajo de prueba");
  await wait(5000);
  const { status, attempts } = must(await db.from("jobs").select("status, attempts").eq("id", job.id).single(), "leer el trabajo de prueba");
  await clean();
  if (status !== "pendiente" || attempts > 0) throw new Stop("Hay un worker de Estudiora abierto en esta base. Ciérralo (Ctrl+C en su ventana) y vuelve a intentarlo.");
}

async function main() {
  if (!existsSync(join(web, ".env.local"))) throw new Stop("Falta web/.env.local. Con la base local en marcha: ./scripts/env-local.sh");
  process.loadEnvFile(join(web, ".env.local"));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!URL.canParse(url) || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Stop("NEXT_PUBLIC_SUPABASE_URL no es la base local (127.0.0.1). Estas pruebas crean y borran cuentas: no corren contra la nube.");
  if (!key) throw new Stop("Falta SUPABASE_SECRET_KEY en web/.env.local.");
  // Lo local no pasa por un proxy.
  process.env.NO_PROXY = process.env.no_proxy = ["127.0.0.1", "localhost", process.env.NO_PROXY].filter(Boolean).join(",");
  db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  mkdirSync(join(web, "e2e/.salida"), { recursive: true });
  if (!(await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false))) throw new Stop("La base local no responde. Abre Docker Desktop y corre: npm run db -- start");
  if (await fetch(`${URL_APP}/api/health`).then(() => true, () => false)) throw new Stop(`Ya hay algo en el puerto ${APP}. ¿Quedó otra corrida abierta?`);
  await clean();
  await checkQueues();

  if (!noBuild || !existsSync(join(web, ".next/BUILD_ID"))) {
    console.log("Compilando la app…");
    for (const [file, params] of [["scripts/pdf-assets.mjs", []], ["scripts/build-sandbox.mjs", []], [require.resolve("next/dist/bin/next"), ["build"]]]) {
      const r = spawnSync(process.execPath, [file, ...params], { cwd: web, env: process.env, encoding: "utf8" });
      if (r.status !== 0) throw new Stop(`La compilación falló:\n${(r.stdout + r.stderr).slice(-3000)}`);
    }
  }
  const env = {
    ...process.env,
    SITE_URL: URL_APP,
    LLM_PROVIDER: "gemini",
    GEMINI_API_KEY: "de-mentira",
    GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${GEMINI}`,
    ANTHROPIC_API_KEY: "",
    JOBS_RUNNER: "",
    E2E_GEMINI_PORT: String(GEMINI),
  };
  start("gemini", "e2e/gemini.mjs", [], env);
  start("app", require.resolve("next/dist/bin/next"), ["start", "-H", "127.0.0.1", "-p", String(APP)], env);
  start("worker", "node_modules/tsx/dist/cli.mjs", ["--conditions=react-server", "worker/ingest.ts"], env);
  for (let i = 0; ; i++) {
    if (await fetch(`${URL_APP}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Stop("La app no arrancó. Mira e2e/.salida/app.log");
    await wait(500);
  }
  const tests = spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", "-c", "e2e/playwright.config.ts", ...rest], { cwd: web, env: { ...env, E2E_URL: URL_APP, E2E_DOMAIN: TEST_DOMAIN }, stdio: "inherit" });
  return new Promise((r) => tests.on("exit", (code) => r(code ?? 1)));
}

let code = 1;
let ending = false;
async function end() {
  if (ending) return;
  ending = true;
  for (const c of running) c.kill();
  if (db) await clean().catch((e) => console.error(e.message));
  process.exit(code);
}
process.on("SIGINT", () => void end());
process.on("SIGTERM", () => void end());
try {
  code = await main();
} catch (e) {
  console.error(e instanceof Stop ? `\n${e.message}` : e);
}
await end();
