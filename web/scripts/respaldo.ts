/**
 * Respaldos de Estudiora desde la computadora (design_docs/respaldos.md). Desde web/:
 *
 *   npm run respaldo -- activar            crea el almacén privado y la clave en Vercel (una sola vez)
 *   npm run respaldo -- lista              qué respaldos hay
 *   npm run respaldo -- bajar <carpeta>    copia los respaldos, cifrados, a una carpeta
 *   npm run respaldo -- comprobar          abre el último y todos sus archivos, sin cambiar nada
 *   npm run respaldo -- restaurar --en=local|<ref de Supabase>
 *
 * Opciones: --desde=<carpeta> (en vez del almacén) y --fecha=2026-12-30 (en vez del último).
 * Restaurar solo agrega lo que falta: no borra ni pisa nada. Nunca muestra claves, correos ni contenido.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BackupError, BASE_PREFIX, countRows, fileBlob, FILES_PREFIX, keysFrom, open, storedFiles, unpackBase, type Keys } from "../lib/respaldo/format";
import { folderStore } from "../lib/respaldo/folder";
import { blobStore, type BackupStore } from "../lib/respaldo/store";

const PROJECT = process.env.NUBE_VERCEL_PROJECT ?? "estudiora";
const SCOPE = process.env.NUBE_VERCEL_SCOPE ?? "dscornejos-7547";
const STORE_NAME = "estudiora-respaldos";
const BATCH_BYTES = 400_000;

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = join(web, ".env.local");
const tmp = mkdtempSync(join(tmpdir(), "estudiora-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

const say = (m: string) => console.log(m);
class Stop extends Error {}

type Row = Record<string, unknown>;

/** Ejecuta un comando de npx. Nunca imprime su salida: puede traer claves o datos. */
function npx(args: string[], { input, allowFail = false, interactive = false }: { input?: string; allowFail?: boolean; interactive?: boolean } = {}) {
  const win = process.platform === "win32";
  const r = spawnSync(win ? "npx.cmd" : "npx", win ? args.map((a) => (/[\s&()^]/.test(a) ? `"${a}"` : a)) : args, {
    cwd: web,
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
const vercel = (args: string[], o?: Parameters<typeof npx>[1]) => npx(["--yes", "vercel@latest", ...args, "--scope", SCOPE], o);

function readEnv(file: string): Record<string, string> {
  const env: Record<string, string> = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return env;
}

// ------------------------------------------------------------------ Vercel: almacén y clave

function linkedDir(): string {
  if (!vercel(["whoami"], { allowFail: true }).ok) {
    say("Entra a Vercel en el navegador…");
    npx(["--yes", "vercel@latest", "login"], { interactive: true });
  }
  const dir = join(tmp, "vercel");
  mkdirSync(dir, { recursive: true });
  vercel(["link", "--yes", "--project", PROJECT, "--cwd", dir]);
  return dir;
}

function pullEnv(dir: string): Record<string, string> {
  const file = join(dir, "produccion.env");
  vercel(["env", "pull", file, "--environment", "production", "--yes", "--cwd", dir]);
  const env = readEnv(file);
  rmSync(file, { force: true });
  return env;
}

/** La clave también queda en web/.env.local: sin ella los respaldos no se abren, ni siquiera los bajados. */
function rememberKey(key: string) {
  const mine = readEnv(envFile).BACKUP_KEY;
  if (mine === key) return;
  if (mine) throw new Stop("web/.env.local tiene otra BACKUP_KEY. No cambié nada: guarda la anterior antes de seguir.");
  const text = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
  appendFileSync(envFile, `${text && !text.endsWith("\n") ? "\n" : ""}# Abre los respaldos (npm run respaldo). No la compartas.\nBACKUP_KEY=${key}\n`, { mode: 0o600 });
}

function activate() {
  const dir = linkedDir();
  const names = vercel(["env", "ls", "production", "--cwd", dir]).out;
  if (/\bBLOB_STORE_ID\b|\bBLOB_READ_WRITE_TOKEN\b/.test(names)) say("Almacén privado: ya estaba.");
  else {
    vercel(["blob", "create-store", STORE_NAME, "--access", "private", "--yes", "--environment", "production", "--cwd", dir]);
    say("Almacén privado: creado.");
  }
  if (/\bBACKUP_KEY\b/.test(names)) {
    const key = pullEnv(dir).BACKUP_KEY;
    if (!key) throw new Stop("Vercel ya tiene BACKUP_KEY pero no deja leerla. No la cambié: con otra no se abrirían los respaldos hechos.");
    rememberKey(key);
    say("Clave: ya estaba.");
  } else {
    // Primero en esta computadora: así no puede quedar una clave en uso que nadie más tenga.
    const key = readEnv(envFile).BACKUP_KEY ?? randomBytes(32).toString("hex");
    rememberKey(key);
    // Legible después para quien administra el proyecto: hace falta para restaurar si se pierde la laptop.
    vercel(["env", "add", "BACKUP_KEY", "production", "--no-sensitive", "--cwd", dir], { input: key });
    say("Clave: guardada en Vercel y en web/.env.local.");
  }
  say("LISTO. Empieza a funcionar con la próxima publicación de la app.");
}

// ------------------------------------------------------------------ De dónde se leen

function source(opts: Options): { store: BackupStore; keys: Keys } {
  const mine = process.env.BACKUP_KEY ?? readEnv(envFile).BACKUP_KEY;
  if (opts.desde) {
    const root = resolve(opts.desde);
    if (!existsSync(root)) throw new Stop("No encuentro esa carpeta.");
    if (!mine) throw new Stop("Falta BACKUP_KEY en web/.env.local. Está en Vercel: proyecto estudiora, Settings, Environment Variables.");
    return { store: folderStore(root), keys: keysFrom(mine) };
  }
  const env = pullEnv(linkedDir());
  const key = env.BACKUP_KEY || mine;
  if (!key) throw new Stop("Los respaldos no están activados: npm run respaldo -- activar");
  if (env.BLOB_READ_WRITE_TOKEN) return { store: blobStore(env.BLOB_READ_WRITE_TOKEN), keys: keysFrom(key) };
  if (!env.VERCEL_OIDC_TOKEN || !env.BLOB_STORE_ID) throw new Stop("Vercel no dio acceso al almacén de respaldos.");
  process.env.VERCEL_OIDC_TOKEN = env.VERCEL_OIDC_TOKEN;
  process.env.BLOB_STORE_ID = env.BLOB_STORE_ID;
  return { store: blobStore(), keys: keysFrom(key) };
}

async function pick(store: BackupStore, date?: string): Promise<string> {
  const names = (await store.list(BASE_PREFIX)).map((b) => b.name).filter((n) => !date || n.startsWith(BASE_PREFIX + date)).sort();
  const name = names.at(-1);
  if (!name) throw new Stop(date ? "No hay ningún respaldo de esa fecha." : "Todavía no hay ningún respaldo.");
  return name;
}

async function openBase(store: BackupStore, keys: Keys, date?: string) {
  const name = await pick(store, date);
  const tables = unpackBase(open(await store.read(name), name, keys));
  say(`Respaldo ${name.slice(BASE_PREFIX.length)}: ${countRows(tables)} filas, ${storedFiles(tables).length} archivos.`);
  return tables;
}

// ------------------------------------------------------------------ Restaurar

type Target = { sql: (q: string) => Row[]; json: <T = Row>(q: string) => T[]; api: SupabaseClient; label: string };

function target(where: string): Target {
  const local = where === "local";
  if (!local && !/^[a-z]{20}$/.test(where)) throw new Stop("--en debe ser «local» o la referencia de un proyecto de Supabase (20 letras).");
  const supabase = (args: string[], o?: Parameters<typeof npx>[1]) => npx(["supabase", ...args], o);
  const rowsOf = (out: string): Row[] => {
    const start = out.search(/[[{]/);
    if (start < 0) return [];
    const v = JSON.parse(out.slice(start));
    const rows = Array.isArray(v) ? v : (v.rows ?? v.result ?? v.data ?? []);
    return Array.isArray(rows) ? rows : [];
  };
  let n = 0;
  const sql = (query: string) => {
    const file = join(tmp, `${++n}.sql`);
    writeFileSync(file, query, { mode: 0o600 });
    try {
      return rowsOf(supabase(["db", "query", ...(local ? [] : [`--remote=${where}`, "--yes"]), "--file", file, "--output-format", "json", "--agent", "no"]).out);
    } finally {
      rmSync(file, { force: true });
    }
  };
  const json = <T = Row>(q: string) => {
    const v = sql(`select coalesce(jsonb_agg(to_jsonb(una_fila)), '[]'::jsonb)::text as j from (${q}) una_fila`)[0]?.j ?? "[]";
    return (typeof v === "string" ? JSON.parse(v) : v) as T[];
  };
  let url: string;
  let key: string | undefined;
  if (local) {
    const env = readEnv(envFile);
    url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    key = env.SUPABASE_SECRET_KEY;
    if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url) || !key) throw new Stop("web/.env.local no apunta a la base local.");
  } else {
    if (!supabase(["projects", "list"], { allowFail: true }).ok) {
      say("Entra a Supabase en el navegador…");
      supabase(["login"], { interactive: true });
    }
    url = `https://${where}.supabase.co`;
    const list = rowsOf(supabase(["projects", "api-keys", `--remote=${where}`, "--reveal", "--output-format", "json", "--agent", "no"]).out);
    key = (list.find((k) => k.type === "secret")?.api_key ?? list.find((k) => k.name === "service_role")?.api_key) as string | undefined;
    if (!key || /[*·•]/.test(key)) throw new Stop("No pude leer la clave secreta de ese proyecto de Supabase.");
  }
  return { sql, json, label: where, api: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

const ident = (s: string) => `"${s.replaceAll('"', '""')}"`;
const quoted = (ids: string[]) => ids.map((i) => `'${i.replaceAll("'", "''")}'`).join(",");
/** Texto entre marcas al azar: ningún contenido puede cerrar la cadena antes de tiempo. */
const literal = (text: string) => {
  const tag = `$d${randomBytes(8).toString("hex")}$`;
  return `${tag}${text}${tag}`;
};

function* batches(rows: string[]) {
  for (let i = 0; i < rows.length; ) {
    const batch: string[] = [];
    for (let size = 0; i < rows.length && (size < BATCH_BYTES || !batch.length); i++) {
      size += Buffer.byteLength(rows[i]);
      batch.push(rows[i]);
    }
    yield `[${batch.join(",")}]`;
  }
}

type User = { id: string; email: string | null; encrypted_password: string | null; raw_user_meta_data: Record<string, unknown> | null; email_confirmed_at: string | null };

async function restore(store: BackupStore, keys: Keys, tables: Map<string, string[]>, to: Target) {
  // Todo lo que puede impedirlo se revisa antes de escribir nada.
  const columns = new Map<string, string[]>();
  for (const { t, c } of to.json<{ t: string; c: string }>(`select c.table_name as t, c.column_name as c from information_schema.columns c
      join information_schema.tables b using (table_schema, table_name)
      where c.table_schema = 'public' and b.table_type = 'BASE TABLE' and c.is_generated = 'NEVER' order by c.ordinal_position`)) {
    columns.set(t, [...(columns.get(t) ?? []), c]);
  }
  const wanted = [...tables.keys()].filter((t) => t.startsWith("public.")).map((t) => t.slice(7));
  const unknown = wanted.filter((t) => !columns.has(t) || Object.keys(JSON.parse(tables.get(`public.${t}`)![0])).some((c) => !columns.get(t)!.includes(c)));
  if (unknown.length) {
    throw new Stop(`A esa base le faltan migraciones (${unknown.join(", ")}). Aplícalas y repite: npm run db -- ${to.label === "local" ? "migration up" : `db push --remote=${to.label}`}. No se cambió nada.`);
  }
  const keyCols = new Map<string, string[]>();
  for (const { t, c } of to.json<{ t: string; c: string }>(`select k.conrelid::regclass::text as t, a.attname as c from pg_constraint k
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
      where k.contype = 'p' and k.connamespace = 'public'::regnamespace`)) {
    const name = t.replace(/^public\./, "").replaceAll('"', "");
    keyCols.set(name, [...(keyCols.get(name) ?? []), c]);
  }
  // Con contador automático, el mismo número puede ser otra fila distinta: solo cuenta como repuesta si es idéntica.
  const counted = new Set(to.json<{ t: string }>("select table_name as t from information_schema.columns where table_schema = 'public' and is_identity = 'YES'").map((r) => r.t));
  const order = parentsFirst(wanted, to);

  const insert = (table: string) => {
    let conflicts = 0;
    let added = 0;
    const rows = tables.get(`public.${table}`)!;
    const use = Object.keys(JSON.parse(rows[0])).map(ident).join(", ");
    const same = keyCols.get(table)!.map((c) => `x.${ident(c)} = b.${ident(c)}`).join(" and ") + (counted.has(table) ? " and to_jsonb(x) = to_jsonb(b)" : "");
    const from = (data: string) => `jsonb_populate_recordset(null::public.${ident(table)}, ${data}::jsonb)`;
    const missing = (data: string) =>
      Number(to.json<{ n: number }>(`select count(*) as n from ${from(data)} b where not exists (select 1 from public.${ident(table)} x where ${same})`)[0].n);
    for (const batch of batches(rows)) {
      const data = literal(batch);
      const before = missing(data);
      if (!before) continue;
      // Los disparadores propios se apagan solo dentro de esta transacción: las filas ya vienen completas.
      to.sql(`do $copia$ begin
        alter table public.${ident(table)} disable trigger user;
        insert into public.${ident(table)} (${use}) overriding system value select ${use} from ${from(data)} on conflict do nothing;
        alter table public.${ident(table)} enable trigger user;
        end $copia$`);
      const after = missing(data);
      added += before - after;
      conflicts += after;
    }
    say(`  ${table}: ${rows.length} en el respaldo, ${added} agregadas${conflicts ? `, ${conflicts} chocan con datos más nuevos y no se tocaron` : ""}`);
    return conflicts;
  };

  // La lista de invitados va primero: si no, la base rechazaría las cuentas.
  let conflicts = order.includes("signup_allowlist") ? insert("signup_allowlist") : 0;
  await restoreUsers((tables.get("auth.users") ?? []).map((r) => JSON.parse(r) as User), to);
  for (const t of order) if (t !== "signup_allowlist") conflicts += insert(t);
  to.sql(`do $$ declare r record; begin
    for r in select table_name t, column_name c from information_schema.columns where table_schema = 'public' and is_identity = 'YES' loop
      execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)', 'public.' || quote_ident(r.t), r.c, r.c, r.t);
    end loop; end $$`);
  const lost = await restoreFiles(store, keys, tables, to);
  return { conflicts, lost };
}

function parentsFirst(tables: string[], to: Target): string[] {
  const links = to.json<{ child: string; parent: string }>(`select distinct a.relname as child, b.relname as parent from pg_constraint k
    join pg_class a on a.oid = k.conrelid join pg_class b on b.oid = k.confrelid
    where k.contype = 'f' and k.connamespace = 'public'::regnamespace and b.relnamespace = 'public'::regnamespace and a.oid <> b.oid`);
  const out: string[] = [];
  let left = tables;
  while (left.length) {
    const ready = left.filter((t) => !links.some((l) => l.child === t && left.includes(l.parent)));
    if (!ready.length) throw new Stop(`No sé en qué orden restaurar: ${left.join(", ")}.`);
    out.push(...ready);
    left = left.filter((t) => !ready.includes(t));
  }
  return out;
}

async function restoreUsers(users: User[], to: Target) {
  const there = new Set(users.length ? to.json<{ id: string }>(`select id from auth.users where id in (${quoted(users.map((u) => u.id))})`).map((u) => u.id) : []);
  const created: string[] = [];
  const [{ n: lastAudit }] = to.json<{ n: number }>("select coalesce(max(id), 0) as n from public.audit_log");
  let taken = 0;
  for (const u of users) {
    if (there.has(u.id) || !u.email) continue;
    // Mismo id y mismo resumen de contraseña: se entra con el correo y la contraseña de siempre.
    const { error } = await to.api.auth.admin.createUser({
      id: u.id,
      email: u.email,
      ...(u.encrypted_password ? { password_hash: u.encrypted_password } : {}),
      email_confirm: Boolean(u.email_confirmed_at),
      user_metadata: u.raw_user_meta_data ?? {},
    });
    if (error?.code === "email_exists") taken++;
    else if (error) throw new Stop(`No pude crear una cuenta (${error.code ?? error.status}).`);
    else created.push(u.id);
  }
  if (taken) throw new Stop("Alguna cuenta ya existe allí con el mismo correo pero creada de nuevo. Restaura en un proyecto vacío.");
  if (created.length) {
    // El alta creó un perfil, consentimientos y su registro: se cambian por los del respaldo, que se copian enseguida.
    // El registro de auditoría no admite borrados: su disparador se apaga solo dentro de esta transacción.
    to.sql(`do $$ begin
      delete from public.consents where owner_id in (${quoted(created)});
      delete from public.profiles where id in (${quoted(created)});
      alter table public.audit_log disable trigger user;
      delete from public.audit_log where id > ${Number(lastAudit)} and actor_id in (${quoted(created)});
      alter table public.audit_log enable trigger user;
      end $$`);
  }
  say(`Cuentas: ${users.length} en el respaldo, ${created.length} creadas.`);
}

async function restoreFiles(store: BackupStore, keys: Keys, tables: Map<string, string[]>, to: Target): Promise<number> {
  const files = storedFiles(tables);
  const have = new Set((await store.list(FILES_PREFIX)).map((b) => b.name));
  let uploaded = 0;
  let lost = 0;
  for (const f of files) {
    if ((await to.api.storage.from(f.bucket).exists(f.name)).data) continue;
    const name = fileBlob(f, keys);
    if (!have.has(name)) {
      lost++;
      continue;
    }
    const { error } = await to.api.storage.from(f.bucket).upload(f.name, open(await store.read(name), name, keys), { contentType: f.mime ?? undefined });
    if (error) throw new Stop("No pude subir un archivo. Repite la orden: sigue donde quedó.");
    uploaded++;
  }
  say(`Archivos: ${files.length} en el respaldo, ${uploaded} subidos${lost ? `, ${lost} que no estaban guardados` : ""}.`);
  return lost;
}

// ------------------------------------------------------------------ Órdenes

async function check(store: BackupStore, keys: Keys, date?: string) {
  const files = storedFiles(await openBase(store, keys, date));
  let bad = 0;
  for (const f of files) {
    const name = fileBlob(f, keys);
    try {
      const plain = open(await store.read(name), name, keys);
      if (f.size !== null && plain.length !== f.size) bad++;
    } catch {
      bad++;
    }
  }
  if (bad) throw new Stop(`${bad} de ${files.length} archivos faltan o no se pueden abrir.`);
  say(`Todo se puede abrir: la base y ${files.length} archivos.`);
}

async function download(store: BackupStore, folder: string) {
  const to = folderStore(resolve(folder));
  const have = new Map((await to.list("")).map((b) => [b.name, b.size]));
  let n = 0;
  for (const b of await store.list("")) {
    if (have.get(b.name) === b.size) continue;
    await to.write(b.name, await store.read(b.name));
    n++;
  }
  say(`${n} archivos nuevos en la carpeta. Siguen cifrados: se abren con la BACKUP_KEY de web/.env.local.`);
}

async function show(store: BackupStore) {
  const all = await store.list("");
  const bases = all.filter((b) => b.name.startsWith(BASE_PREFIX)).sort((a, b) => (a.name < b.name ? 1 : -1));
  for (const b of bases) say(`  ${b.name.slice(BASE_PREFIX.length)}  ${(b.size / 1e6).toFixed(1)} MB`);
  const size = all.reduce((s, b) => s + b.size, 0);
  say(`${bases.length} respaldos y ${all.filter((b) => b.name.startsWith(FILES_PREFIX)).length} archivos: ${(size / 1e6).toFixed(0)} MB de 1000.`);
}

type Options = { desde?: string; fecha?: string; en?: string };

async function main() {
  const [order, ...rest] = process.argv.slice(2);
  const opts: Options = {};
  const words: string[] = [];
  for (const a of rest) {
    const m = /^--(desde|fecha|en)=(.+)$/.exec(a);
    if (m) opts[m[1] as keyof Options] = m[2];
    else if (a.startsWith("--")) throw new Stop(`No conozco la opción ${a}.`);
    else words.push(a);
  }
  if (opts.fecha && !/^\d{4}-\d\d-\d\d$/.test(opts.fecha)) throw new Stop("--fecha va como 2026-12-30.");
  if (order === "activar") return activate();
  if (order === "bajar" && !words[0]) throw new Stop("Di en qué carpeta: npm run respaldo -- bajar <carpeta>");
  if (order === "restaurar" && !opts.en) throw new Stop("Di dónde: --en=local o --en=<referencia del proyecto de Supabase>.");
  if (!["lista", "bajar", "comprobar", "restaurar"].includes(order)) {
    throw new Stop("Órdenes: activar, lista, bajar <carpeta>, comprobar, restaurar --en=local|<ref>. Más en web/README.md.");
  }
  const { store, keys } = source(opts);
  if (order === "lista") return show(store);
  if (order === "bajar") return download(store, words[0]);
  if (order === "comprobar") return check(store, keys, opts.fecha);
  const tables = await openBase(store, keys, opts.fecha);
  const { conflicts, lost } = await restore(store, keys, tables, target(opts.en!));
  say(conflicts || lost ? "TERMINADO, con lo que se indica arriba sin reponer." : "LISTO: todo lo del respaldo está en su sitio.");
  if (lost) process.exitCode = 2;
}

const messages: Record<string, string> = {
  clave_invalida: "BACKUP_KEY no tiene el formato esperado.",
  clave_o_contenido: "El respaldo no se abre: la clave no es la suya o el archivo está dañado.",
  almacen: "El almacén de respaldos de Vercel no respondió o no dio acceso.",
  no_esta: "Falta un archivo del respaldo.",
};
main().catch((e) => {
  const text = e instanceof Stop ? e.message : e instanceof BackupError ? (messages[e.code] ?? `Respaldo ilegible (${e.code}).`) : `Error inesperado: ${e?.name ?? "desconocido"}`;
  console.error(text);
  process.exitCode = 1;
});
