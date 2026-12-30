/**
 * Lleva Estudiora de esta computadora a la nube (Supabase + Vercel, planes gratis).
 * Uso, desde web/ con Docker Desktop abierto y la base local en marcha:  npm run nube
 *
 * Pide entrar a Supabase y a Vercel en el navegador si hace falta. Después: aplica las migraciones,
 * cierra el registro, copia las cuentas con su material y guarda las claves en Vercel.
 * Se puede repetir: no duplica ni pisa lo que ya está en la nube, y en la base local solo lee.
 * Nunca muestra claves, correos ni contenido.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const REF = process.env.NUBE_SUPABASE_REF ?? "ubfdtgijykjqeldgpqfq";
const PROJECT = process.env.NUBE_VERCEL_PROJECT ?? "estudiora";
const SCOPE = process.env.NUBE_VERCEL_SCOPE ?? "dscornejos-7547";
const SITE = process.env.NUBE_SITE_URL ?? "https://estudiora-kappa.vercel.app";
const CLOUD_URL = `https://${REF}.supabase.co`;
const BUCKETS = { material: "material", laminas: "laminas" };
/** No se copian: la auditoría, los intentos de entrada y los avisos son de cada base; lo demás es interno. */
const SKIP = new Set(["audit_log", "login_attempts", "signup_allowlist", "job_llm_responses", "push_subscriptions", "reminder_settings", "reminder_config"]);
const BATCH_BYTES = 400_000;

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "estudiora-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

const say = (m) => console.log(m);
class Stop extends Error {}

/** Ejecuta un comando de npx. Nunca imprime su salida: puede traer claves o datos. */
function npx(args, { input, interactive = false, cwd = web, allowFail = false } = {}) {
  const win = process.platform === "win32";
  const r = spawnSync(win ? "npx.cmd" : "npx", win ? args.map((a) => (/[\s&()^]/.test(a) ? `"${a}"` : a)) : args, {
    cwd,
    input,
    shell: win,
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1", VERCEL_TELEMETRY_DISABLED: "1" },
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 1024,
    stdio: interactive ? "inherit" : ["pipe", "pipe", "pipe"],
  });
  if (r.status !== 0 && !allowFail) throw new Stop(`Falló: ${args.slice(0, 4).join(" ")}`);
  return { ok: r.status === 0, out: r.stdout ?? "" };
}
const supabase = (args, o) => npx(["supabase", ...args], o);
const vercel = (args, o) => npx(["--yes", "vercel@latest", ...args, "--scope", SCOPE], o);

let n = 0;
function sql(query, remote) {
  const file = join(tmp, `${++n}.sql`);
  writeFileSync(file, query, { mode: 0o600 });
  const { out } = supabase(["db", "query", ...(remote ? [`--remote=${REF}`, "--yes"] : []), "--file", file, "--output-format", "json", "--agent", "no"]);
  rmSync(file);
  return rowsOf(out);
}
function rowsOf(out) {
  const start = out.search(/[[{]/);
  if (start < 0) return [];
  const v = JSON.parse(out.slice(start));
  const rows = Array.isArray(v) ? v : (v.rows ?? v.result ?? v.data ?? []);
  return Array.isArray(rows) ? rows : [];
}
/** Una sola columna JSON: así no importa cómo dé formato la CLI a cada tipo. */
const json = (query, remote) => {
  const v = sql(`select coalesce(jsonb_agg(to_jsonb(una_fila)), '[]'::jsonb)::text as j from (${query}) una_fila`, remote)[0]?.j ?? "[]";
  return typeof v === "string" ? JSON.parse(v) : v;
};

function localEnv() {
  const file = join(web, ".env.local");
  if (!existsSync(file)) throw new Stop("No encuentro web/.env.local.");
  const env = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "GEMINI_API_KEY"]) {
    if (!env[k]) throw new Stop(`Falta ${k} en web/.env.local.`);
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.NEXT_PUBLIC_SUPABASE_URL)) {
    throw new Stop("web/.env.local no apunta a la base local: no hay nada que copiar.");
  }
  return env;
}

function login() {
  if (!supabase(["projects", "list"], { allowFail: true }).ok) {
    say("Entra a Supabase en el navegador…");
    supabase(["login"], { interactive: true });
  }
  if (!vercel(["whoami"], { allowFail: true }).ok) {
    say("Entra a Vercel en el navegador…");
    npx(["--yes", "vercel@latest", "login"], { interactive: true });
  }
}

function cloudKey() {
  const list = rowsOf(supabase(["projects", "api-keys", `--remote=${REF}`, "--reveal", "--output-format", "json", "--agent", "no"]).out);
  const key = list.find((k) => k.type === "secret")?.api_key ?? list.find((k) => k.name === "service_role")?.api_key;
  if (!key || /[*·•]/.test(key)) throw new Stop("No pude leer la clave secreta del proyecto de Supabase.");
  return key;
}

function pushAuthConfig() {
  const dir = join(tmp, "config");
  mkdirSync(join(dir, "supabase"), { recursive: true });
  // Solo lo que cambia en la nube; lo que no se declara queda como está.
  const config = {
    project_id: "estudiora",
    auth: {
      site_url: SITE,
      additional_redirect_urls: [`${SITE}/auth/confirm`],
      enable_signup: false,
      minimum_password_length: 10,
      password_requirements: "letters_digits",
    },
  };
  writeFileSync(join(dir, "supabase", "config.jsonc"), JSON.stringify(config));
  return supabase(["config", "push", `--remote=${REF}`, "--yes", "--workdir", dir], { allowFail: true }).ok;
}

const columnsQuery = `select c.table_name as t, c.column_name as c from information_schema.columns c
  join information_schema.tables b using (table_schema, table_name)
  where c.table_schema = 'public' and b.table_type = 'BASE TABLE' and c.is_generated = 'NEVER' order by c.ordinal_position`;
function columns(remote) {
  const map = new Map();
  for (const { t, c } of json(columnsQuery, remote)) map.set(t, [...(map.get(t) ?? []), c]);
  return map;
}
const ident = (s) => `"${s.replaceAll('"', '""')}"`;
const list = (ids) => ids.map((i) => `'${i}'`).join(",");

async function copyAccounts(local, cloud) {
  const users = json(`select id, email, encrypted_password as hash, raw_user_meta_data as meta from auth.users u
    where email_confirmed_at is not null and exists (select 1 from public.courses c where c.owner_id = u.id)`);
  if (!users.length) throw new Stop("La base local no tiene ninguna cuenta con materias.");
  const { error } = await cloud.from("signup_allowlist").upsert(
    users.map((u) => ({ email_hash: createHash("sha256").update(u.email.toLowerCase()).digest("hex") })),
  );
  if (error) throw new Stop("No pude cerrar el registro en la nube.");

  const created = [];
  for (const u of users) {
    const { data: found } = await cloud.auth.admin.getUserById(u.id);
    if (found?.user) continue;
    // Mismo id y mismo resumen de contraseña: se entra con el correo y la contraseña de siempre.
    const { error: e } = await cloud.auth.admin.createUser({
      id: u.id,
      email: u.email,
      password_hash: u.hash,
      email_confirm: true,
      user_metadata: u.meta,
    });
    if (e) throw new Stop(`No pude crear la cuenta en la nube (${e.code ?? e.status}).`);
    created.push(u.id);
  }
  const ids = users.map((u) => u.id);
  if (created.length) {
    // El alta creó un perfil y consentimientos nuevos: se cambian por los originales, que se copian abajo.
    sql(`do $$ begin delete from public.consents where owner_id in (${list(created)}); delete from public.profiles where id in (${list(created)}); end $$`, true);
  }
  say(`Cuentas: ${ids.length} (${created.length} nuevas en la nube).`);
  return ids;
}

/** Primero las tablas a las que otras apuntan: la nube comprueba cada referencia al insertar. */
function parentsFirst(tables) {
  const links = json(`select distinct a.relname as child, b.relname as parent from pg_constraint k
    join pg_class a on a.oid = k.conrelid join pg_class b on b.oid = k.confrelid
    where k.contype = 'f' and k.connamespace = 'public'::regnamespace and b.relnamespace = 'public'::regnamespace and a.oid <> b.oid`, true);
  const out = [];
  let left = tables;
  while (left.length) {
    const ready = left.filter((t) => !links.some((l) => l.child === t && left.includes(l.parent)));
    if (!ready.length) throw new Stop(`No sé en qué orden copiar: ${left.join(", ")}.`);
    out.push(...ready);
    left = left.filter((t) => !ready.includes(t));
  }
  return out;
}

function copyRows(ids) {
  const here = columns(false);
  const there = columns(true);
  for (const table of parentsFirst([...here.keys()])) {
    const cols = here.get(table);
    if (SKIP.has(table)) continue;
    const owner = cols.includes("owner_id") ? "owner_id" : table === "profiles" ? "id" : null;
    if (!owner || !there.has(table)) {
      say(`  ${table}: sin copiar (no tiene dueño o no existe en la nube)`);
      continue;
    }
    const use = cols.filter((c) => there.get(table).includes(c)).map(ident).join(", ");
    // Los trabajos a medias no se copian: volverían a gastar cuota de IA en la nube. Leer escaneos sin IA sí:
    // con los disparadores apagados nadie lo volvería a encolar allí.
    const where = `${owner} in (${list(ids)})${table === "jobs" ? " and (status in ('hecho', 'error') or (kind = 'ocr' and params ->> 'engine' = 'local'))" : ""}`;
    const rows = json(`select ${use} from public.${ident(table)} where ${where}`);
    for (let i = 0; i < rows.length; ) {
      const batch = [];
      for (let size = 0; i < rows.length && (size < BATCH_BYTES || !batch.length); i++) {
        const row = JSON.stringify(rows[i]);
        size += Buffer.byteLength(row);
        batch.push(row);
      }
      const tag = `$d${randomBytes(8).toString("hex")}$`;
      // Un solo comando por envío (la CLI no admite varios). Los disparadores propios se apagan solo
      // dentro de esta transacción: las filas ya vienen completas.
      sql(
        `do $copia$ begin
         alter table public.${ident(table)} disable trigger user;
         insert into public.${ident(table)} (${use}) overriding system value
         select ${use} from jsonb_populate_recordset(null::public.${ident(table)}, ${tag}[${batch.join(",")}]${tag}::jsonb)
         on conflict do nothing;
         alter table public.${ident(table)} enable trigger user;
         end $copia$`,
        true,
      );
    }
    const [{ n: total }] = json(`select count(*) as n from public.${ident(table)} where ${where}`, true);
    say(`  ${table}: ${rows.length} aquí, ${total} en la nube${Number(total) < rows.length ? "  ← FALTAN" : ""}`);
    if (Number(total) < rows.length) throw new Stop(`No se copió todo en ${table}.`);
  }
  // Los contadores automáticos siguen después de lo copiado.
  sql(
    `do $$ declare r record; begin
       for r in select table_name t, column_name c from information_schema.columns where table_schema = 'public' and is_identity = 'YES' loop
         execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)', 'public.' || r.t, r.c, r.c, r.t);
       end loop; end $$`,
    true,
  );
}

async function copyFiles(local, cloud, ids) {
  const files = [
    ...json(`select object_key, mime from public.uploads where status = 'listo' and owner_id in (${list(ids)})`).map((f) => ({ ...f, bucket: BUCKETS.material })),
    ...json(`select object_key, 'image/jpeg' as mime from public.diagrams where owner_id in (${list(ids)})`).map((f) => ({ ...f, bucket: BUCKETS.laminas })),
  ];
  let copied = 0;
  let missing = 0;
  for (const f of files) {
    if ((await cloud.storage.from(f.bucket).exists(f.object_key)).data) continue;
    const { data, error } = await local.storage.from(f.bucket).download(f.object_key);
    if (error) {
      missing++;
      continue;
    }
    const up = await cloud.storage.from(f.bucket).upload(f.object_key, Buffer.from(await data.arrayBuffer()), { contentType: f.mime ?? data.type });
    if (up.error) throw new Stop("No pude subir un archivo a la nube.");
    copied++;
  }
  say(`Archivos: ${files.length} en total, ${copied} subidos ahora${missing ? `, ${missing} que ya no estaban aquí` : ""}.`);
}

function vercelSecrets(env, key) {
  const dir = join(tmp, "vercel");
  mkdirSync(dir, { recursive: true });
  vercel(["link", "--yes", "--project", PROJECT, "--cwd", dir]);
  const existing = vercel(["env", "ls", "production", "--cwd", dir]).out;
  const put = (name, value, onlyIfMissing) => {
    if (onlyIfMissing && new RegExp(`\\b${name}\\b`).test(existing)) return;
    vercel(["env", "add", name, "production", "--sensitive", "--force", "--cwd", dir], { input: value });
    say(`  ${name}: guardada`);
  };
  put("SUPABASE_SECRET_KEY", key);
  put("GEMINI_API_KEY", env.GEMINI_API_KEY);
  for (const k of ["LLM_GENERATION_MODEL", "LLM_PLANNING_MODEL", "LLM_FALLBACK_MODEL"]) if (env[k]) put(k, env[k]);
  put("LOGIN_THROTTLE_SECRET", randomBytes(32).toString("hex"), true);
  put("CRON_SECRET", randomBytes(32).toString("hex"), true);
  put("ANTIVIRUS", "vercel-sandbox"); // ClamAV en una máquina aislada del plan gratuito (design_docs/antivirus.md)
}

/** Lo que falta en la base local se perdería al copiar: la nube lo dejaría vacío (material sin texto, por ejemplo). */
function requireLocalMigrations() {
  const done = new Set(json("select version from supabase_migrations.schema_migrations").map((m) => m.version));
  const missing = readdirSync(join(web, "supabase", "migrations")).filter((f) => f.endsWith(".sql") && !done.has(f.split("_")[0]));
  if (missing.length) throw new Stop(`A la base de esta computadora le faltan ${missing.length} migraciones. Ejecuta: npm run db -- migration up   y vuelve a intentarlo. No se cambió nada.`);
}

async function main() {
  const env = localEnv();
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  if (!json("select 1 as uno").length) throw new Stop("La base local no responde. Abre Docker Desktop y ejecuta: npm run db -- start");
  requireLocalMigrations();
  login();
  const key = cloudKey();
  say("Aplicando migraciones en la nube…");
  supabase(["db", "push", `--remote=${REF}`, "--yes"]);
  const cloud = createClient(CLOUD_URL, key, opts);
  const local = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, opts);
  const ids = await copyAccounts(local, cloud);
  say("Copiando material y avances…");
  copyRows(ids);
  await copyFiles(local, cloud, ids);
  if (!pushAuthConfig()) say("Aviso: no pude ajustar la dirección de los correos en Supabase (el registro queda cerrado igual).");
  say("Guardando claves en Vercel…");
  vercelSecrets(env, key);
  say("LISTO");
}

main().catch((e) => {
  console.error(e instanceof Stop ? e.message : `Error inesperado: ${e?.name ?? "desconocido"}`);
  process.exitCode = 1;
});
