/**
 * Revisa un desarrollo línea por línea, sin IA: cada línea debe decir lo mismo que la anterior (misma
 * expresión, o ecuación con las mismas soluciones). Señala solo lo que puede demostrar con números; ante
 * la duda (varias incógnitas, unidades mezcladas, texto) se salta la línea y lo dice.
 */
import { evaluate, hasDecimals, MathError, parseExpr, tidyMath, variables, type Env, type Node } from "./expr";
import { parseUnit } from "./units";

export type WorkIssue = { line: number; from: number; why: "distinto" | "soluciones" | "pierde" | "no_cumple" };
/** checked: líneas comparadas de verdad. skipped: escritas pero no comparables (números de línea desde 0). */
export type WorkReview = { issue: WorkIssue | null; checked: number; skipped: number[] };

type Line = { parts: Node[]; name: string | null; approx: boolean };

const SAMPLES = [0.731, 1.327, 2.183, 3.419, -0.613, -1.741, -2.359, 5.127];
const envFor = (vars: string[], round: number): Env => Object.fromEntries(vars.map((v, i) => [v, SAMPLES[(round + i * 3) % SAMPLES.length] * (1 + i * 0.17)]));
const LOOSE = 0.02;
const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(1e-9, Math.abs(a), Math.abs(b)) || (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9);
const base = (name: string) => name.replace(/_.*$/, "");

/** Quita la unidad del final: 100/5 m/s. Si hay unidades por el medio, no se puede leer con seguridad. */
function part(text: string): Node | null {
  let s = text.trim();
  const tail = /^(.*[\d)}])\s+([\p{L}°%µμ].*)$/u.exec(s);
  if (tail && parseUnit(tail[2])) s = tail[1];
  if (/\d\s*(?:kg|km|cm|mm|m\/s|mol|min|N|J|W|Pa|Hz|K|°C)(?![\p{L}(])/u.test(s)) return null;
  try {
    return parseExpr(s);
  } catch (e) {
    if (e instanceof MathError) return null;
    throw e;
  }
}

function readLine(raw: string): Line | null {
  const s = tidyMath(raw.replace(/\$/g, " ")).replace(/^\s*(?:=>|⇒|→|∴|\d+[).]\s)\s*/, "").replace(/[\s.;]+$/, "");
  if (/[<>≤≥≠±]/.test(s)) return null;
  const texts = s.replace(/≈/g, "=").split("=");
  if (texts.length > 1 && texts[0].trim() === "") texts.shift();
  // f(x) = …: el nombre de la función no es un producto.
  const fn = texts.length > 1 ? /^\s*([a-zA-Z]'*)\s*\(\s*[a-zA-Z]\s*\)\s*$/.exec(texts[0]) : null;
  const parts = texts.map((t, i) => (i === 0 && fn ? ({ k: "var", name: `${fn[1]}()` } as Node) : part(t)));
  if (parts.some((p) => p === null)) return null;
  const nodes = parts as Node[];
  const first = nodes[0];
  const name = nodes.length > 1 && first.k === "var" && !variables(nodes[1]).has(first.name) ? first.name : null;
  return { parts: nodes, name, approx: s.includes("≈") || nodes.some(hasDecimals) };
}

/** true / false si se puede afirmar; null si no. */
function sameValue(a: Node, b: Node, approx: boolean): boolean | null {
  const [va, vb] = [variables(a), variables(b)];
  if (va.size !== vb.size || [...va].some((v) => !vb.has(v))) {
    // x - x = 0: puede quedarse sin letras, pero no ganar otras (sustituir datos no es un error).
    if (vb.size > 0 || va.size === 0) return null;
  }
  const vars = [...va];
  const tol = approx ? LOOSE : 1e-7;
  let seen = 0;
  let equal = 0;
  for (let i = 0; i < SAMPLES.length; i++) {
    const env = envFor(vars, i);
    const [x, y] = [evaluate(a, env), evaluate(b, env)];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    seen++;
    if (close(x, y, tol)) equal++;
  }
  if (seen === 0) return null;
  if (equal === seen) return true;
  // Letras contra un número: 2x + 3 → 11 pudo ser sustituir x.
  return vb.size === 0 && va.size > 0 ? null : false;
}

type Equation = { l: Node; r: Node; approx: boolean };

/** ¿Cumple env la ecuación? null si no se puede evaluar. */
function holds(q: Equation, env: Env, approx: boolean): boolean | null {
  const [l, r] = [evaluate(q.l, env), evaluate(q.r, env)];
  if (!Number.isFinite(l) || !Number.isFinite(r)) return null;
  const scale = Math.max(Math.abs(l), Math.abs(r), 1);
  const gap = Math.abs(l - r) / scale;
  return gap <= (approx || q.approx ? LOOSE : 1e-6) ? true : gap > (approx || q.approx ? 0.1 : 1e-3) ? false : null;
}

/** Raíces reales de una ecuación de una variable, buscando cambios de signo y afinando. */
function roots(q: Equation, v: string): number[] {
  const f = (x: number) => evaluate(q.l, { [v]: x }) - evaluate(q.r, { [v]: x });
  const grid: number[] = [];
  for (let x = -20.0137; x <= 20; x += 0.05) grid.push(x);
  for (let k = 0; k <= 60; k++) grid.push(20 * 1.12 ** k * 1.0007, -20 * 1.12 ** k * 1.0007);
  grid.sort((a, b) => a - b);
  const ys = grid.map(f);
  const out: number[] = [];
  const add = (x: number) => {
    if (Number.isFinite(f(x)) && Math.abs(f(x)) <= 1e-7 * (1 + Math.abs(evaluate(q.l, { [v]: x }))) && !out.some((o) => close(o, x, 1e-6))) out.push(x);
  };
  for (let i = 1; i < grid.length; i++) {
    const [ya, yb] = [ys[i - 1], ys[i]];
    if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
    if (ya * yb <= 0) {
      let [a, b] = [grid[i - 1], grid[i]];
      const sa = Math.sign(ya);
      for (let n = 0; n < 80; n++) {
        const m = (a + b) / 2;
        if (Math.sign(f(m)) === sa) a = m;
        else b = m;
      }
      add((a + b) / 2);
    } else if (i + 1 < grid.length && Math.abs(yb) < Math.abs(ya) && Math.abs(yb) < Math.abs(ys[i + 1])) {
      // Raíz doble: toca el cero sin cruzarlo.
      let [a, b] = [grid[i - 1], grid[i + 1]];
      for (let n = 0; n < 120; n++) {
        const [m1, m2] = [a + (b - a) / 3, b - (b - a) / 3];
        if (Math.abs(f(m1)) < Math.abs(f(m2))) b = m2;
        else a = m1;
      }
      add((a + b) / 2);
    }
    if (out.length > 40) break;
  }
  return out;
}

const eqVars = (q: Equation) => new Set([...variables(q.l), ...variables(q.r)]);

function compareEquations(prev: Equation, next: Equation): WorkIssue["why"] | "ok" | null {
  const [vp, vn] = [eqVars(prev), eqVars(next)];
  if (vp.size !== vn.size || [...vp].some((v) => !vn.has(v))) return null;
  const vars = [...vp];
  const ratios: number[] = [];
  for (let i = 0; i < SAMPLES.length; i++) {
    const env = envFor(vars, i);
    const [a, b] = [evaluate(prev.l, env) - evaluate(prev.r, env), evaluate(next.l, env) - evaluate(next.r, env)];
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) > 1e-9) ratios.push(b / a);
  }
  if (ratios.length >= 3 && ratios[0] !== 0 && ratios.every((r) => close(r, ratios[0], 1e-7))) return "ok";
  if (vars.length !== 1) return null;
  const [rp, rn] = [roots(prev, vars[0]), roots(next, vars[0])];
  if (rp.length === 0 || rn.length === 0 || rp.length > 12 || rn.length > 12) return null;
  const approx = prev.approx || next.approx;
  if (rn.some((x) => holds(prev, { [vars[0]]: x }, approx) === false)) {
    // Elevar al cuadrado o multiplicar por x añade soluciones: no es un error si las de antes siguen.
    return rp.every((x) => holds(next, { [vars[0]]: x }, approx) === true) ? null : "soluciones";
  }
  if (rp.some((x) => holds(next, { [vars[0]]: x }, approx) === false)) return "pierde";
  return "ok";
}

/** Separar casos: x - 3 = 0 deja fuera soluciones que aparecen más abajo, o viene de un producto de más arriba. */
function splitsCases(q: Equation, prev: Equation, others: { above: Equation[]; below: Equation[] }, why: "soluciones" | "pierde"): boolean {
  const v = [...eqVars(q)][0];
  if (why === "soluciones") return others.above.some((o) => ["ok", "pierde"].includes(compareEquations(o, q) ?? ""));
  return roots(prev, v).every((x) => holds(q, { [v]: x }, false) !== false || others.below.some((o) => eqVars(o).size === 1 && eqVars(o).has(v) && holds(o, { [v]: x }, o.approx) === true));
}

export function reviewWork(text: string): WorkReview {
  const raw = text.split("\n").slice(0, 40);
  const lines: { at: number; line: Line }[] = [];
  const skipped: number[] = [];
  raw.forEach((r, at) => {
    if (!r.trim()) return;
    // "x = 2, x = -3" en una línea: cada una por separado.
    const pieces = /=.*[,;].*=/.test(r) ? r.split(/[,;](?!\d)|\s+[yo]\s+/) : [r];
    for (const p of pieces) {
      const line = readLine(p);
      if (line) lines.push({ at, line });
      else if (!skipped.includes(at)) skipped.push(at);
    }
  });

  let checked = 0;
  const issue = (line: number, from: number, why: WorkIssue["why"]): WorkReview => ({ issue: { line, from, why }, checked, skipped });
  for (let i = 0; i < lines.length; i++) {
    const { at, line } = lines[i];
    // Dentro de la línea: x = 6/2 = 3.
    for (let j = line.name || line.parts.length > 2 ? 2 : line.parts.length; j < line.parts.length; j++) {
      const same = sameValue(line.parts[j - 1], line.parts[j], line.approx);
      if (same === false) return issue(at, at, "distinto");
      if (same) checked++;
    }
    if (i === 0) continue;
    const value = line.parts[line.name ? 1 : 0];
    const before = lines.slice(0, i).reverse();
    if (line.name) {
      const v = line.name;
      const free = [...variables(value)];
      // Con la última ecuación de la que sale: x = 3 tiene que cumplirla.
      const source = before.find(({ line: p }) => p.parts.length === 2 && p.name !== v && [...variables(p.parts[0]), ...variables(p.parts[1])].some((x) => x === v || x === base(v)));
      if (source) {
        const q: Equation = { l: source.line.parts[0], r: source.line.parts[1], approx: source.line.approx };
        const key = eqVars(q).has(v) ? v : base(v);
        if ([...eqVars(q)].some((x) => x !== key && !free.includes(x))) continue;
        const results = SAMPLES.map((_, k) => {
          const env = envFor(free, k);
          return holds(q, { ...env, [key]: evaluate(value, env) }, line.approx);
        }).filter((r) => r !== null);
        if (results.length > 0 && results.every((r) => r === false)) return issue(at, source.at, "no_cumple");
        if (results.length > 0 && results.every((r) => r === true)) checked++;
        else if (!skipped.includes(at)) skipped.push(at);
        continue;
      }
      const twin = before.find(({ line: p }) => p.name === v);
      const same = twin ? sameValue(twin.line.parts[twin.line.parts.length - 1], value, line.approx || twin.line.approx) : null;
      if (twin && same === false) return issue(at, twin.at, "distinto");
      if (same) checked++;
      else if (!skipped.includes(at)) skipped.push(at);
      continue;
    }
    const prev = before[0];
    const p = prev.line;
    let result: WorkIssue["why"] | "ok" | null = null;
    if (line.parts.length === 2 && p.parts.length === 2) {
      const equations = (ls: typeof lines) => ls.filter((x) => x.line.parts.length === 2).map(({ line: x }): Equation => ({ l: x.parts[0], r: x.parts[1], approx: x.approx }));
      const [[q], [last]] = [equations([lines[i]]), equations([prev])];
      result = compareEquations(last, q);
      if ((result === "soluciones" || result === "pierde") && ((p.name && variables(p.parts[1]).size === 0) || splitsCases(q, last, { above: equations(lines.slice(0, i - 1)), below: equations(lines.slice(i + 1)) }, result))) result = null;
    }
    else if (line.parts.length !== 2 && (p.parts.length !== 2 || p.name)) {
      const same = sameValue(p.parts[p.parts.length - 1], value, line.approx || p.approx);
      result = same === null ? null : same ? "ok" : "distinto";
    }
    if (result === "ok") checked++;
    else if (result) return issue(at, prev.at, result);
    else if (!skipped.includes(at)) skipped.push(at);
  }
  return { issue: null, checked, skipped };
}
