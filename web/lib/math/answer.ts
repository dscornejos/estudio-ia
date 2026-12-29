/**
 * Compara el resultado que escribe el estudiante con el del ejercicio, sin IA: 3/4 = 0,75, 2(x+1) = 2x+2,
 * 72 km/h = 20 m/s, x = 2 y x = -3 en cualquier orden. Solo da un veredicto cuando entiende las dos
 * respuestas; si la del ejercicio es un texto o algo que no sabe leer, checkable() es false.
 */
import { evaluate, hasDecimals, isProse, MathError, parseExpr, tidyMath, toTex, variables, type Env, type Node, type NumberMode } from "./expr";
import { parseUnit, type Unit } from "./units";

/** Una cantidad o expresión. whole: leída entera, con las letras como variables. */
type Value = { name: string | null; whole: Node | null; amount: Node | null; unit: Unit | null; inexact: boolean; raw: string };
type Item = { kind: "value"; value: Value; also: Value[] } | { kind: "equation"; name: string | null; left: Node; right: Node };
type Reading = { items: Item[]; tuple: boolean };

export type Why = "redondeo" | "falta_unidad" | "unidad" | "signo" | "inverso" | "decimal" | "constante" | "letras" | "faltan" | "sobran" | "igualdad";
/** casi: el camino está bien y falta un detalle; no cuenta como fallo. */
export type Verdict = { status: "bien" | "casi" | "mal"; why?: Why } | { status: "ilegible" };

const NAME = /^\s*(?:(?:\\?Delta|Δ)\s*)?\\?[\p{L}][\p{L}\p{N}]*'*(?:_(?:\{[^{}]*\}|[\p{L}\p{N}]))?'*\s*(?:\(\s*[\p{L}\p{N}]\s*\))?\s*$/u;
const DERIVATIVE = /^\s*\\frac\s*\{\s*(?:d|\\partial)[^{}]*\}\s*\{\s*(?:d|\\partial)[^{}]*\}\s*$|^\s*\\(?:int|lim|sum)(?![a-zA-Z])|\\(?:bar|vec|hat|overline|binom|cap|cup)(?![a-zA-Z])/;
const MAX = 400;

/** Parte por separadores que estén fuera de paréntesis. */
function splitTop(s: string, isSep: (s: string, i: number) => number): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if ("([{".includes(s[i])) depth++;
    else if (")]}".includes(s[i])) depth--;
    const len = depth === 0 ? isSep(s, i) : 0;
    if (len) {
      out.push(s.slice(from, i));
      from = i + len;
      i = from - 1;
    }
  }
  return [...out, s.slice(from)];
}

const digit = (c: string | undefined) => !!c && c >= "0" && c <= "9";
const looseComma = (s: string, i: number) => (s[i] === ";" || (s[i] === "," && !(digit(s[i - 1]) && digit(s[i + 1]))) ? 1 : 0);
const anyComma = (s: string, i: number) => (s[i] === ";" || s[i] === "," ? 1 : 0);

/** Un único par de paréntesis que envuelve todo. */
function unwrap(s: string, open: string, close: string): string | null {
  const t = s.trim();
  if (!t.startsWith(open) || !t.endsWith(close)) return null;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if ("([{".includes(t[i])) depth++;
    else if (")]}".includes(t[i]) && --depth === 0 && i < t.length - 1) return null;
  }
  return t.slice(open.length, t.length - close.length);
}

function clean(text: string): string {
  let s = text
    .replace(/\$\s*,?\s*(?:y|o|e|u|ó)\s*\$/g, " ; ")
    .replace(/\$\s*[,;]\s*\$/g, " ; ")
    .replace(/\\(?:text|mathrm)\s*\{\s*,?\s*(?:y|o|e|u|ó)\s*\}/g, " ; ")
    .replace(/\$\$?|\\[()[\]]/g, " ")
    .replace(/S\/\.?\s*(-?\d[\d.,]*(?: \d{3}(?!\d))*)/g, "$1 soles");
  s = tidyMath(s)
    .replace(/^\s*(?:la\s+)?(?:respuesta|resultado|soluci[oó]n)(?:\s+(?:es|final))*\s*:?\s+/i, "")
    .replace(/^\s*(?:aproximadamente|aprox\.?|~)\s*/i, "≈")
    .replace(/([\d)}°])\s+(?:y|o)\s+(?=[-+\d(√]|\\?[\p{L}][\p{L}\p{N}_{}]*\s*=)/gu, "$1 ; ");
  return s.replace(/[\s.]+$/, "").trim();
}

function tryParse(s: string, mode: NumberMode): Node | null {
  try {
    return parseExpr(s, mode);
  } catch (e) {
    if (e instanceof MathError) return null;
    throw e;
  }
}

/** Separa número y unidad: el número no puede llevar variables y lo que sigue debe ser una unidad entera. */
function readAmount(s: string, mode: NumberMode): { amount: Node; unit: Unit } | null {
  for (let i = 1; i < s.length; i++) {
    if (!/[\p{L}µμΩ°%€\\]/u.test(s[i]) || !/[\d)}\]°]|pi/.test(s.slice(0, i).trimEnd().slice(-2))) continue;
    if (/[\p{L}\\*/^+-]$/u.test(s.slice(0, i).trimEnd().replace(/pi$/, "0"))) continue;
    const unit = parseUnit(s.slice(i));
    if (!unit) continue;
    const amount = tryParse(s.slice(0, i), mode);
    if (amount && variables(amount).size === 0) return { amount, unit };
  }
  return null;
}

function readValue(raw: string, name: string | null, mode: NumberMode, approx: boolean): Value | null {
  // "12 personas": una sola palabra que no es unidad acompaña al número y no cambia el resultado.
  const counted = /^(-?[\d.,]+)\s+([\p{L}]{4,})$/u.exec(raw.trim());
  const s = counted && !parseUnit(counted[2]) && !tryParse(raw, mode) ? counted[1] : raw;
  const q = readAmount(s, mode);
  const whole = tryParse(s, mode);
  if (!q && !whole) return null;
  const plain = whole && variables(whole).size === 0 ? whole : null;
  const node = q?.amount ?? whole!;
  return { name, whole, amount: q?.amount ?? plain, unit: q?.unit ?? null, inexact: approx || hasDecimals(node), raw };
}

function readItem(raw: string, mode: NumberMode): Item | null {
  const approx = raw.includes("≈");
  const parts = splitTop(raw.replace(/≈/g, "="), (s, i) => (s[i] === "=" ? 1 : 0)).map((p) => p.trim());
  if (parts[0] === "") parts.shift();
  if (parts.length === 0 || parts.some((p) => p === "")) return null;
  const named = parts.length > 1 && (NAME.test(parts[0]) || DERIVATIVE.test(parts[0]));
  const name = named ? parts[0].replace(/\s/g, "") : null;
  if (parts.length === 2 && !named) {
    const [left, right] = parts.map((p) => tryParse(p, mode));
    // "70 × 72 = 5040 mL/min": una cuenta con su resultado, no una ecuación con las letras de la unidad.
    if (left && variables(left).size === 0 && readAmount(parts[1], mode)) return asItem([readValue(parts[1], null, mode, approx)]);
    return left && right && variables(left).size + variables(right).size > 0 ? { kind: "equation", name: null, left, right } : left && right ? asItem([readValue(parts[1], null, mode, approx)]) : null;
  }
  // 5/2 = 2,5: cualquiera de las formas intermedias vale.
  return asItem((named ? parts.slice(1) : parts).map((p) => readValue(p, name, mode, approx)));
}

function asItem(values: (Value | null)[]): Item | null {
  const last = values[values.length - 1];
  if (!last) return null;
  return { kind: "value", value: last, also: values.slice(0, -1).filter((v): v is Value => v !== null) };
}

function readWith(s: string, mode: NumberMode, list = false): Reading | null {
  // Conjunto {2, -3} y punto (2, 3), con o sin nombre delante.
  const bare = s.replace(/^\s*(?:\\vec\s*\{\s*\w+\s*\}|[\p{L}]\w*)\s*(?:=|\\in(?![a-zA-Z])|∈)?\s*(?=\(|\\?\{|\\langle)/u, "");
  const set = unwrap(bare.replace(/\\([{}])/g, "$1"), "{", "}");
  const inside = unwrap(bare.replace(/\\langle/g, "(").replace(/\\rangle/g, ")"), "(", ")");
  const point = inside !== null && splitTop(inside, anyComma).length > 1 ? inside : null;
  // Intervalos y desigualdades no se comparan.
  if (set === null && point === null && /^\s*[[(].*[,;].*[\])]\s*$/.test(s)) return null;
  const group = set ?? point;
  const parts = (group !== null ? splitTop(group, group.includes(";") ? (t, i) => (t[i] === ";" ? 1 : 0) : anyComma) : splitTop(s, list ? anyComma : looseComma)).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 8) return null;
  const items: Item[] = [];
  for (const p of parts.flatMap((x) => (x.includes("±") ? [x.replace(/±/g, "+"), x.replace(/±/g, "-")] : [x]))) {
    const it = readItem(p, mode);
    if (!it) return null;
    items.push(it);
  }
  return { items, tuple: point !== null };
}

/** Lecturas posibles: 1,200 puede ser mil doscientos o uno con dos décimas. */
function read(text: string, typed = false): Reading[] {
  if (text.length > MAX) return [];
  const s = clean(text);
  if (!s || (typed && isProse(s))) return [];
  const modes: NumberMode[] = ["decimal"];
  if (/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?!\d)/.test(s)) modes.push("comma");
  if (/(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?!\d)/.test(s)) modes.push("dot");
  // "2,5" escrito a mano también puede ser una lista: 2 y 5.
  const lists = typed && /\d,\d/.test(s) ? [readWith(s, "decimal", true)] : [];
  return [...modes.map((m) => readWith(s, m)), ...lists].filter((r): r is Reading => r !== null);
}

/** Puntos de prueba: positivos y negativos, sin valores redondos que oculten una diferencia. */
const POINTS = [0.731, 1.327, 2.183, 3.419, 0.267, -0.613, -1.741, -2.359, 5.127, 0.119];
const at = (vars: string[], round: number): Env => Object.fromEntries(vars.map((v, i) => [v, POINTS[(round * (i + 1) + i * 3) % POINTS.length] * (1 + i * 0.137)]));

const EXACT = 1e-9;
const ROUNDED = 0.005;
const NEAR = 0.02;

/** 0: igual. 1: igual salvo redondeo. 2: cerca. 3: distinto. */
function closeness(a: number, b: number, inexact: boolean): 0 | 1 | 2 | 3 {
  if (a === b) return 0;
  const rel = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
  if (rel <= EXACT || (Math.abs(a) < 1e-12 && Math.abs(b) < 1e-12)) return 0;
  if (!inexact) return 3;
  return rel <= ROUNDED ? 1 : rel <= NEAR ? 2 : 3;
}

function numbers(a: number, b: number, inexact: boolean): Verdict {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { status: "ilegible" };
  const c = closeness(a, b, inexact);
  if (c === 0) return { status: "bien" };
  if (c === 1) return { status: "bien", why: "redondeo" };
  if (c === 2) return { status: "casi", why: "redondeo" };
  if (closeness(a, -b, inexact) <= 1) return { status: "mal", why: "signo" };
  if (b !== 0 && closeness(a, 1 / b, inexact) <= 1) return { status: "mal", why: "inverso" };
  const power = a !== 0 && a / b > 0 ? Math.log10(a / b) : NaN;
  if (Math.abs(power) >= 0.99 && Math.abs(power) < 10 && Math.abs(power - Math.round(power)) < 1e-3) return { status: "mal", why: "decimal" };
  return { status: "mal" };
}

const substitute = (n: Node, from: string, to: string): Node =>
  JSON.parse(JSON.stringify(n), (_, v: unknown) => (v && typeof v === "object" && (v as Node).k === "var" && (v as { name: string }).name === from ? { k: "var", name: to } : v)) as Node;

/** Valores de las dos en varios puntos donde ambas existen. null si casi no hay ninguno. */
function samples(e: (env: Env) => number, g: (env: Env) => number, vars: string[]): [number, number][] | null {
  const out: [number, number][] = [];
  let mismatch = 0;
  for (let i = 0; i < 20; i++) {
    const env = at(vars, i);
    const [a, b] = [e(env), g(env)];
    if (Number.isFinite(a) && Number.isFinite(b)) out.push([a, b]);
    // Donde solo una existe (ln x y ln|x|) no se compara, pero tampoco prueba nada.
    else if (Number.isFinite(a) !== Number.isFinite(b)) mismatch++;
  }
  return out.length >= 3 && mismatch <= 14 ? out : null;
}

function expressions(e: Node, gIn: Node, inexact: boolean): Verdict {
  let g = gIn;
  const known = variables(e);
  for (const v of variables(g)) {
    if (known.has(v)) continue;
    // El teclado del celular pone mayúsculas; la constante de integración puede llamarse C, c o k.
    const same = [...known].find((k) => k.toLowerCase() === v.toLowerCase()) ?? (known.has("C") && /^[ckK]$/.test(v) ? "C" : null);
    if (same) g = substitute(g, v, same);
  }
  const used = variables(g);
  if ([...used].some((v) => !known.has(v))) return { status: "mal", why: "letras" };
  const vars = [...known];
  if (vars.length === 0) return numbers(evaluate(e), evaluate(g), inexact);
  const pairs = samples((env) => evaluate(e, env), (env) => evaluate(g, env), vars);
  if (!pairs) return { status: "ilegible" };
  const worst = Math.max(...pairs.map(([a, b]) => closeness(a, b, inexact)));
  if (worst === 0) return { status: "bien" };
  if (worst === 1) return { status: "bien", why: "redondeo" };
  // Integral: cambia solo la constante (o falta escribirla).
  if (known.has("C") && vars.length > 1) {
    const zero = (n: Node) => (env: Env) => evaluate(n, { ...env, C: 0 });
    const shift = (env: Env) => evaluate(e, { ...env, C: 1 }) - evaluate(e, { ...env, C: 0 });
    const diffs = samples(zero(e), zero(g), vars)?.map(([a, b]) => a - b);
    const additive = samples(shift, () => 1, vars)?.every(([a]) => Math.abs(a - 1) < 1e-9);
    if (diffs && additive && diffs.every((d) => Math.abs(d - diffs[0]) < 1e-6 * (1 + Math.abs(d)))) return used.has("C") ? { status: "bien" } : { status: "casi", why: "constante" };
  }
  if (pairs.every(([a, b]) => closeness(a, -b, inexact) <= 1)) return { status: "mal", why: "signo" };
  if (pairs.every(([a, b]) => closeness(a, 1 / b, inexact) <= 1)) return { status: "mal", why: "inverso" };
  return { status: "mal" };
}

/** Contar soles o latidos sin escribirlo no es un error de unidades. */
const OPTIONAL_UNIT = new Set(["PEN1", "USD1", "EUR1", "latidos1"]);
const squash = (s: string) => s.replace(/\s/g, "").toLowerCase();

/** "100 pa" o "5 n": el celular cambia mayúsculas. Si es la unidad pedida, vale. */
function withUnitOf(e: Value, g: Value): Value {
  const m = e.unit && !g.unit && /^(.*?[\d)])\s*(\p{L}.*)$/u.exec(g.raw.trim());
  const amount = m && squash(m[2]) === squash(e.unit!.text) ? tryParse(m[1], "decimal") : null;
  return amount && variables(amount).size === 0 ? { ...g, amount, unit: e.unit } : g;
}

function values(e: Value, given: Value): Verdict {
  const g = withUnitOf(e, given);
  const inexact = e.inexact || g.inexact;
  if (e.amount && g.amount) {
    const [a, b] = [evaluate(e.amount), evaluate(g.amount)];
    if (e.unit && g.unit) {
      if (e.unit.dims !== g.unit.dims) return squash(e.unit.text).replace("°", "") === squash(g.unit.text).replace("°", "") ? numbers(a, b, inexact) : { status: "mal", why: "unidad" };
      return numbers(a * e.unit.factor, b * g.unit.factor, inexact);
    }
    if (e.unit) {
      if (e.unit.dims === "" && closeness(a * e.unit.factor, b, inexact) <= 1) return { status: "bien" };
      const v = numbers(a, b, inexact);
      return v.status === "bien" && !OPTIONAL_UNIT.has(e.unit.dims) ? { status: "casi", why: "falta_unidad" } : v;
    }
    const plain = numbers(a, b, inexact);
    // 0,25 y 25 %: la unidad sin dimensión también vale convertida.
    return plain.status !== "bien" && g.unit?.dims === "" && closeness(a, b * g.unit.factor, inexact) <= 1 ? { status: "bien" } : plain;
  }
  if (!e.whole || !g.whole) return e.whole && !g.whole ? { status: "mal" } : { status: "ilegible" };
  return expressions(e.whole, g.whole, inexact);
}

/** Dos ecuaciones iguales salvo un factor: 2x + 4y = 6 y x + 2y = 3. */
function equations(e: { left: Node; right: Node }, g: { left: Node; right: Node }): Verdict {
  const vars = [...new Set([e.left, e.right].flatMap((n) => [...variables(n)]))];
  if ([g.left, g.right].some((n) => [...variables(n)].some((v) => !vars.includes(v)))) return { status: "mal", why: "letras" };
  const f = (q: { left: Node; right: Node }) => (env: Env) => evaluate(q.left, env) - evaluate(q.right, env);
  const pairs = samples(f(e), f(g), vars)?.filter(([a]) => Math.abs(a) > 1e-9);
  if (!pairs || pairs.length < 3) return { status: "ilegible" };
  const ratio = pairs[0][1] / pairs[0][0];
  return ratio !== 0 && pairs.every(([a, b]) => Math.abs(b / a - ratio) < 1e-7 * Math.abs(ratio)) ? { status: "bien" } : { status: "mal" };
}

const asEquation = (i: Item) => (i.kind === "equation" ? i : i.value.name && /^\p{L}(_\w+)?$/u.test(i.value.name) && i.value.whole ? { left: { k: "var", name: i.value.name } as Node, right: i.value.whole } : null);
const ORDER = { bien: 0, casi: 1, mal: 2, ilegible: 3 } as const;
const best = (vs: Verdict[]) => vs.reduce((a, b) => (ORDER[b.status] < ORDER[a.status] ? b : a));

function compareItems(e: Item, g: Item): Verdict {
  if (e.kind === "value" && g.kind === "value") return best([e.value, ...e.also].map((x) => values(x, g.value)));
  const [x, y] = [asEquation(e), asEquation(g)];
  if (x && y) return equations(x, y);
  return e.kind === "equation" && g.kind === "value" ? { status: "casi", why: "igualdad" } : { status: "mal" };
}

const nameOf = (i: Item) => (i.kind === "value" ? i.value.name : null);
const baseName = (n: string | null) => n?.replace(/_.*$|\d+$/, "") ?? null;

function compareReadings(e: Reading, g: Reading): Verdict {
  if (e.items.length === 1 && g.items.length === 1) return compareItems(e.items[0], g.items[0]);
  const names = e.items.map(nameOf);
  const distinct = names.every((n) => n !== null) && new Set(names.map(baseName)).size === names.length;
  const given = g.items.map(nameOf);
  const byName = distinct && given.every((n) => n !== null);
  // Un punto, o x = 2, y = 3 escrito sin nombres: importa el orden.
  if (e.tuple || (distinct && !byName)) {
    if (e.items.length !== g.items.length) return { status: "mal", why: g.items.length < e.items.length ? "faltan" : "sobran" };
    return worst(e.items.map((x, i) => compareItems(x, g.items[i])));
  }
  if (byName) {
    const found = e.items.map((x) => g.items.find((y) => nameOf(y)!.toLowerCase() === nameOf(x)!.toLowerCase()));
    if (found.some((y) => !y)) return { status: "mal", why: "faltan" };
    return worst(e.items.map((x, i) => compareItems(x, found[i]!)));
  }
  // Varias soluciones, en cualquier orden y sin repetir.
  const left = [...e.items];
  const got: Verdict[] = [];
  let extra = 0;
  for (const y of g.items) {
    const scored = left.map((x) => compareItems(x, y));
    const i = scored.findIndex((v) => v === best(scored));
    if (scored.length === 0 || ORDER[scored[i].status] > 1) extra++;
    else {
      got.push(scored[i]);
      left.splice(i, 1);
    }
  }
  if (extra > 0) return got.length === 0 ? { status: "mal" } : { status: "mal", why: left.length === 0 ? "sobran" : undefined };
  if (left.length > 0) return { status: "casi", why: "faltan" };
  return worst(got);
}

const worst = (vs: Verdict[]) => vs.reduce((a, b) => (ORDER[b.status] > ORDER[a.status] ? b : a));

/** "pH 7.4" o "PAM: 93" cuando la respuesta es "pH = 7.4": el nombre sin signo = no son letras de más. */
function withoutName(expected: string, given: string): string {
  const [only, ...more] = read(expected)[0]?.items ?? [];
  const name = only?.kind === "value" && only.value.amount && more.length === 0 ? only.value.name : null;
  const s = given.trim();
  if (!name || s.slice(0, name.length).toLowerCase() !== name.toLowerCase()) return given;
  const rest = /^(?:\s*:\s*|\s+)(-?\d.*)$/.exec(s.slice(name.length));
  return rest ? rest[1] : given;
}

/** ¿Se puede corregir sola? Un texto, una desigualdad o una matriz no. */
export function checkable(expected: string | null | undefined): boolean {
  if (!expected) return false;
  // Solo letras ("NaOH", "No"): sería leer una palabra como un producto.
  const bare = expected.replace(/\$|\\[()[\]]/g, "").trim();
  if (/^\p{L}{2,}$/u.test(bare) || /(?:^|\s)(?:el|la|los|las|es|son|si|se|no|de|en|con|al|un|una|hay)\s/i.test(bare)) return false;
  // "10 a 20", "5-HT": un rango o una sigla.
  if (/\d\s+a\s+\d/.test(bare) || (!/[$=\\]/.test(expected) && /[A-Z]{2}/.test(bare) && !read(expected).some((r) => r.items.some((i) => i.kind === "value" && i.value.amount)))) return false;
  return read(expected).some((r) => r.items.every((i) => i.kind === "equation" || (i.value.amount ? Number.isFinite(evaluate(i.value.amount)) : i.value.whole !== null)));
}

export function checkAnswer(expected: string, givenRaw: string): Verdict {
  const given = withoutName(expected, givenRaw);
  const e = read(expected);
  const g = read(given, true);
  if (e.length === 0 || g.length === 0) return { status: "ilegible" };
  return best(e.flatMap((x) => g.map((y) => compareReadings(x, y))));
}

/** LaTeX de lo que se va entendiendo, o null si aún no se puede leer. */
export function preview(given: string): string | null {
  const s = clean(given);
  if (!s || s.length > MAX || isProse(s)) return null;
  const show = (part: string) =>
    splitTop(part, (t, i) => ("=≈±".includes(t[i]) ? 1 : 0)).length > 1 || part.includes("±") ? part.split(/([=≈±])/).map((p) => (p === "≈" ? "\\approx " : p === "±" ? "\\pm " : p === "=" ? "=" : p.trim() ? one(p) : "")) : [one(part)];
  const one = (p: string): string | null => {
    const q = readAmount(p.trim(), "decimal");
    if (q) return `${toTex(q.amount)}\\ \\text{${q.unit.text.replace(/\^\s*[({]?(-?\d)[)}]?|(?<=\p{L})(\d)/gu, (_, a?: string, b?: string) => [...(a ?? b)!].map((c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)])).join("")).replace(/[*]/g, "·").replace(/%/g, "\\%")}}`;
    const n = tryParse(p, "decimal");
    return n && toTex(n);
  };
  const inside = unwrap(s, "(", ")");
  const point = inside !== null && splitTop(inside, anyComma).length > 1;
  const parts = splitTop(point ? inside : s, point ? anyComma : looseComma);
  const tex = parts.map((p) => show(p));
  if (tex.some((t) => t.some((x) => x === null))) return null;
  const joined = tex.map((t) => t.join("")).join(",\\; ");
  return point ? `\\left(${joined}\\right)` : joined;
}

