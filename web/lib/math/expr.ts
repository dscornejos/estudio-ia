/**
 * Expresiones matemáticas sin IA ni eval: lee lo que se escribe en un teclado (2x^2, sen(x)/3, √2) y el
 * LaTeX que devuelve el modelo, las evalúa y las vuelve a escribir en LaTeX para la vista previa.
 * Lo que no entiende lanza MathError: quien llama decide no corregir, nunca adivinar.
 */
export class MathError extends Error {}

export type Node =
  | { k: "num"; v: number; raw: string }
  | { k: "var"; name: string }
  | { k: "const"; name: "pi" | "e" }
  | { k: "neg" | "abs" | "fact" | "deg" | "pct"; a: Node }
  | { k: "add" | "sub" | "mul" | "div" | "pow"; a: Node; b: Node }
  | { k: "root"; a: Node; n: Node | null }
  | { k: "fn"; name: Fn; a: Node; base: Node | null };

const FNS = ["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "ln", "log", "exp"] as const;
export type Fn = (typeof FNS)[number];
const FN_ALIASES: Record<string, Fn> = { sen: "sin", tg: "tan", ctg: "cot", cosec: "csc", arcsen: "arcsin", arctg: "arctan", senh: "sinh", ...Object.fromEntries(FNS.map((f) => [f, f])) };
const GREEK = ["alpha", "beta", "gamma", "delta", "epsilon", "theta", "lambda", "mu", "rho", "sigma", "tau", "phi", "omega", "Delta", "Omega", "Sigma", "Phi"];
const GREEK_CHARS: Record<string, string> = { α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "epsilon", θ: "theta", λ: "lambda", μ: "mu", µ: "mu", ρ: "rho", σ: "sigma", τ: "tau", φ: "phi", ω: "omega", Δ: "Delta", Ω: "Omega", Σ: "Sigma", Φ: "Phi" };
const WORDS = [...Object.keys(FN_ALIASES), ...GREEK, "sqrt", "raiz", "pi"].sort((a, b) => b.length - a.length);
/** Cuatro letras seguidas que no son una función son una palabra, no un producto. */
const MAX_LETTERS = 3;
const MAX_LENGTH = 400;
const MAX_DEPTH = 40;

const SUPERS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Unifica símbolos del teclado y órdenes de LaTeX que significan lo mismo. */
export function tidyMath(s: string): string {
  return s
    .replace(/\\(?:left|right|big|Big|bigg|Bigg|displaystyle|limits)(?![a-zA-Z])/g, "")
    .replace(/\\(?:text|mathrm|textrm|mathbf|operatorname|mathit)\s*\{([^{}]*)\}/g, " $1 ")
    .replace(/(\d)(?:\\[,;:!]|~|\\ |[ \u00a0\u202f])(?=\d{3}(?!\d))/g, "$1")
    .replace(/\{,\}/g, ",")
    .replace(/\\[,;:! ]|~|\\q?quad(?![a-zA-Z])/g, " ")
    .replace(/\\(?:cdot|times|ast)(?![a-zA-Z])|[×·⋅∙]|\*(?=[^*])/g, "*")
    .replace(/\\div(?![a-zA-Z])|÷|∕/g, "/")
    .replace(/\\[dtc]frac(?![a-zA-Z])/g, "\\frac")
    .replace(/\\frac\s*(\d)\s*(\d)/g, "\\frac{$1}{$2}")
    .replace(/\^\s*(?:\{\s*\\circ\s*\}|\\circ)|\\degree(?![a-zA-Z])|º/g, "°")
    .replace(/\\pm(?![a-zA-Z])|\+\/-|\+-/g, "±")
    .replace(/\\(?:approx|simeq)(?![a-zA-Z])|≃|≅/g, "≈")
    .replace(/\\pi(?![a-zA-Z])|π/g, " pi ")
    .replace(/\\%/g, "%")
    .replace(/\*\*/g, "^")
    .replace(/[−–—]/g, "-")
    .replace(/½/g, "(1/2)").replace(/¼/g, "(1/4)").replace(/¾/g, "(3/4)")
    .replace(/(⁻?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, minus: string, d: string) => `^(${minus ? "-" : ""}${[...d].map((c) => SUPERS.indexOf(c)).join("")})`)
    // 3 x 10^8: la equis hace de signo por.
    .replace(/(\d)\s*[xX]\s*10\s*\^/g, "$1*10^");
}

/** decimal: coma y punto son decimales. comma / dot: ese signo separa miles. */
export type NumberMode = "decimal" | "comma" | "dot";

type Tok = { t: "num"; v: number; raw: string } | { t: "var"; name: string } | { t: "const"; name: "pi" | "e" } | { t: "fn"; name: Fn } | { t: "op"; v: string };

function tokenize(src: string, mode: NumberMode): Tok[] {
  const s = mode === "comma" ? src.replace(/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?!\d)/g, (m) => m.replace(/,/g, "")) : mode === "dot" ? src.replace(/(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?!\d)/g, (m) => m.replace(/\./g, "")) : src;
  const out: Tok[] = [];
  let letters = 0;
  let i = 0;
  const variable = (name: string) => {
    let rest = s.slice(i);
    const sub = /^\s*_\s*(?:\{([^{}]{1,12})\}|([\p{L}\p{N}]))|^(\d+)/u.exec(rest);
    if (sub) {
      i += sub[0].length;
      name += `_${(sub[1] ?? sub[2] ?? sub[3]).trim()}`;
    }
    rest = s.slice(i);
    const prime = /^'+/.exec(rest);
    if (prime) {
      i += prime[0].length;
      name += prime[0];
    }
    out.push({ t: "var", name });
  };
  while (i < s.length) {
    const rest = s.slice(i);
    const ws = /^\s+/.exec(rest);
    if (ws) {
      i += ws[0].length;
      letters = 0;
      continue;
    }
    const num = /^(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:E[+-]?\d+)?/.exec(rest);
    if (num) {
      const raw = num[0].replace(",", ".");
      out.push({ t: "num", v: Number(raw), raw });
      i += num[0].length;
      letters = 0;
      continue;
    }
    if (rest[0] === "\\") {
      const cmd = /^\\([a-zA-Z]+)/.exec(rest)?.[1];
      if (!cmd) {
        if (/^\\[{}|]/.test(rest)) {
          out.push({ t: "op", v: rest[1] === "{" ? "(" : rest[1] === "}" ? ")" : "|" });
          i += 2;
          continue;
        }
        throw new MathError("símbolo");
      }
      i += cmd.length + 1;
      letters = 0;
      if (Object.hasOwn(FN_ALIASES, cmd)) out.push({ t: "fn", name: FN_ALIASES[cmd] });
      else if (cmd === "frac" || cmd === "sqrt") out.push({ t: "op", v: `\\${cmd}` });
      else if (cmd === "vert" || cmd === "lvert" || cmd === "rvert") out.push({ t: "op", v: "|" });
      else if (GREEK.includes(cmd.replace(/^var/, ""))) variable(cmd.replace(/^var/, ""));
      else throw new MathError(`\\${cmd}`);
      continue;
    }
    if (rest[0] === "√") {
      out.push({ t: "op", v: "\\sqrt" });
      i++;
      continue;
    }
    if (Object.hasOwn(GREEK_CHARS, rest[0])) {
      i++;
      variable(GREEK_CHARS[rest[0]]);
      continue;
    }
    if (/^[a-zA-ZñÑ]/.test(rest)) {
      const word = WORDS.find((w) => rest.startsWith(w));
      if (word) {
        i += word.length;
        letters = 0;
        if (Object.hasOwn(FN_ALIASES, word)) out.push({ t: "fn", name: FN_ALIASES[word] });
        else if (word === "pi") out.push({ t: "const", name: "pi" });
        else if (word === "sqrt" || word === "raiz") out.push({ t: "op", v: "\\sqrt" });
        else variable(word);
        continue;
      }
      if (++letters > MAX_LETTERS) throw new MathError("palabra");
      i++;
      if (rest[0] === "e" && rest[1] !== "_") out.push({ t: "const", name: "e" });
      else variable(rest[0]);
      continue;
    }
    if (!"+-*/^()[]{}|!°%_".includes(rest[0])) throw new MathError(rest[0]);
    letters = 0;
    out.push({ t: "op", v: rest[0] });
    i++;
  }
  return out;
}

class Parser {
  private p = 0;
  private abs = 0;
  private depth = 0;
  constructor(private toks: Tok[]) {}

  parse(): Node {
    if (this.toks.length === 0) throw new MathError("vacío");
    const n = this.expr();
    if (this.p < this.toks.length) throw new MathError("sobra texto");
    return n;
  }

  private op(...v: string[]) {
    const t = this.toks[this.p];
    return t?.t === "op" && v.includes(t.v);
  }
  private eat(v: string) {
    if (!this.op(v)) return false;
    this.p++;
    return true;
  }
  private need(v: string) {
    if (!this.eat(v)) throw new MathError(`falta ${v}`);
  }

  private expr(): Node {
    if (++this.depth > MAX_DEPTH) throw new MathError("demasiado anidada");
    let a = this.term();
    while (this.op("+", "-")) {
      const add = this.eat("+") || (this.p++, false);
      a = { k: add ? "add" : "sub", a, b: this.term() };
    }
    this.depth--;
    return a;
  }

  private term(): Node {
    let a = this.signed();
    for (;;) {
      if (this.eat("*")) a = { k: "mul", a, b: this.signed() };
      else if (this.eat("/")) a = { k: "div", a, b: this.signed() };
      else if (this.startsFactor()) {
        const prev = this.toks[this.p - 1];
        const next = this.toks[this.p];
        // "2 3" no se sabe qué es; "2½" puede ser producto o número mixto.
        if (next.t === "num" && prev.t === "num") throw new MathError("dos números seguidos");
        const b = this.power();
        if (prev.t === "num" && next.t === "op" && next.v === "\\frac" && a.k === "num" && b.k === "div" && b.a.k === "num" && b.b.k === "num") throw new MathError("número mixto");
        a = { k: "mul", a, b };
      } else return a;
    }
  }

  private signed(): Node {
    if (this.eat("-")) return { k: "neg", a: this.signed() };
    if (this.eat("+")) return this.signed();
    return this.power();
  }

  private startsFactor(): boolean {
    const t = this.toks[this.p];
    if (!t) return false;
    if (t.t !== "op") return true;
    return ["(", "[", "{", "\\frac", "\\sqrt"].includes(t.v) || (t.v === "|" && this.abs === 0);
  }

  private power(): Node {
    const base = this.postfix();
    return this.eat("^") ? { k: "pow", a: base, b: this.exponent() } : base;
  }

  private exponent(): Node {
    if (++this.depth > MAX_DEPTH) throw new MathError("demasiado anidada");
    const n: Node = this.eat("-") ? { k: "neg", a: this.exponent() } : this.eat("+") ? this.exponent() : this.power();
    this.depth--;
    return n;
  }

  private postfix(): Node {
    let a = this.atom();
    for (;;) {
      if (this.eat("!")) a = { k: "fact", a };
      else if (this.eat("°")) a = { k: "deg", a };
      else if (this.eat("%")) a = { k: "pct", a };
      else return a;
    }
  }

  private group(open: string, close: string): Node {
    this.need(open);
    const outer = this.abs;
    this.abs = 0;
    const n = this.expr();
    this.abs = outer;
    this.need(close);
    return n;
  }

  /** Argumento de \frac: {…} o, como en LaTeX, el símbolo que sigue. */
  private arg(): Node {
    return this.op("{") ? this.group("{", "}") : this.atom();
  }

  private atom(): Node {
    const t = this.toks[this.p];
    if (!t) throw new MathError("incompleta");
    if (t.t === "num" || t.t === "var" || t.t === "const") {
      this.p++;
      return t.t === "num" ? { k: "num", v: t.v, raw: t.raw } : t.t === "var" ? { k: "var", name: t.name } : { k: "const", name: t.name };
    }
    if (t.t === "fn") return this.fn(t.name);
    if (t.v === "(") return this.group("(", ")");
    if (t.v === "[") return this.group("[", "]");
    if (t.v === "{") return this.group("{", "}");
    if (t.v === "|") {
      this.p++;
      this.abs++;
      const a = this.expr();
      this.abs--;
      this.need("|");
      return { k: "abs", a };
    }
    if (t.v === "\\frac") {
      this.p++;
      const a = this.arg();
      return { k: "div", a, b: this.arg() };
    }
    if (t.v === "\\sqrt") {
      this.p++;
      const n = this.op("[") ? this.group("[", "]") : null;
      return { k: "root", a: this.arg(), n };
    }
    throw new MathError(t.v);
  }

  private fn(name: Fn): Node {
    this.p++;
    let base: Node | null = null;
    let power: Node | null = null;
    for (;;) {
      if (!base && this.eat("_")) base = this.arg();
      else if (!power && this.eat("^")) power = this.exponent();
      else break;
    }
    if (base && name !== "log") throw new MathError("base");
    let a: Node;
    if (this.op("(", "[", "{", "|")) a = this.atom();
    else {
      // sen 2x: el argumento sigue hasta un signo u otra función.
      if (this.op("-")) a = this.signed();
      else a = this.power();
      while (this.startsFactor() && this.toks[this.p].t !== "fn" && !this.op("(", "[", "|")) a = { k: "mul", a, b: this.power() };
    }
    const inverse: Partial<Record<Fn, Fn>> = { sin: "arcsin", cos: "arccos", tan: "arctan" };
    if (power?.k === "neg" && power.a.k === "num" && power.a.v === 1 && inverse[name]) return { k: "fn", name: inverse[name], a, base };
    const f: Node = { k: "fn", name, a, base };
    return power ? { k: "pow", a: f, b: power } : f;
  }
}

/** "uso la ley", "no se": dos palabras seguidas que no son funciones. No es una fórmula. */
export function isProse(text: string): boolean {
  const words = text.split(/\s+/);
  const word = (w: string | undefined) => !!w && /^\p{L}{2,}$/u.test(w) && !WORDS.includes(w);
  return words.some((w, i) => word(w) && word(words[i + 1]));
}

/** Espera el texto ya pasado por tidyMath. */
export function parseExpr(text: string, mode: NumberMode = "decimal"): Node {
  if (text.length > MAX_LENGTH) throw new MathError("muy larga");
  return new Parser(tokenize(text, mode)).parse();
}

const LOG10 = Math.LN10;

function factorial(n: number): number {
  if (n < 0 || n > 170 || !Number.isInteger(n)) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/** Raíz real: la cúbica de un negativo existe, aunque Math.pow no la dé. */
function realPow(a: number, b: number): number {
  if (a < 0 && !Number.isInteger(b)) {
    for (const q of [3, 5, 7]) {
      const p = b * q;
      if (Math.abs(p - Math.round(p)) < 1e-12) return (Math.round(p) % 2 ? -1 : 1) * Math.pow(-a, b);
    }
    return NaN;
  }
  return Math.pow(a, b);
}

const APPLY: Record<Fn, (x: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, cot: (x) => 1 / Math.tan(x), sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x),
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  ln: Math.log, log: (x) => Math.log(x) / LOG10, exp: Math.exp,
};

export type Env = Record<string, number>;

export function evaluate(n: Node, env: Env = {}): number {
  switch (n.k) {
    case "num": return n.v;
    case "var": return env[n.name] ?? NaN;
    case "const": return n.name === "pi" ? Math.PI : Math.E;
    case "neg": return -evaluate(n.a, env);
    case "abs": return Math.abs(evaluate(n.a, env));
    case "fact": return factorial(evaluate(n.a, env));
    case "deg": return (evaluate(n.a, env) * Math.PI) / 180;
    case "pct": return evaluate(n.a, env) / 100;
    case "add": return evaluate(n.a, env) + evaluate(n.b, env);
    case "sub": return evaluate(n.a, env) - evaluate(n.b, env);
    case "mul": return evaluate(n.a, env) * evaluate(n.b, env);
    case "div": return evaluate(n.a, env) / evaluate(n.b, env);
    case "pow": return realPow(evaluate(n.a, env), evaluate(n.b, env));
    case "root": return realPow(evaluate(n.a, env), 1 / (n.n ? evaluate(n.n, env) : 2));
    case "fn": {
      const x = evaluate(n.a, env);
      return n.base ? Math.log(x) / Math.log(evaluate(n.base, env)) : APPLY[n.name](x);
    }
  }
}

function children(n: Node): Node[] {
  return [("a" in n && n.a) || null, ("b" in n && n.b) || null, (n.k === "root" && n.n) || null, (n.k === "fn" && n.base) || null].filter((x): x is Node => !!x);
}

export function some(n: Node, test: (n: Node) => boolean): boolean {
  return test(n) || children(n).some((c) => some(c, test));
}

export function variables(n: Node): Set<string> {
  const out = new Set<string>();
  some(n, (x) => (x.k === "var" && out.add(x.name), false));
  return out;
}

export const hasDecimals = (n: Node) => some(n, (x) => x.k === "num" && x.raw.includes("."));

const RANK = { add: 1, sub: 1, neg: 2, mul: 3, div: 5, pow: 4 } as const;
const rank = (n: Node) => RANK[n.k as keyof typeof RANK] ?? 5;
const paren = (n: Node, min: number) => (rank(n) < min ? `\\left(${toTex(n)}\\right)` : toTex(n));
const fnTex = (n: Fn) => (["sin", "arcsin", "sinh"].includes(n) ? `\\operatorname{${n.replace("sin", "sen")}}` : `\\${n}`);

function nameTex(name: string): string {
  const [, base, sub, prime] = /^([^_']+)(?:_([^']*))?('*)$/.exec(name) ?? [null, name, undefined, ""];
  const b = base!.length > 1 ? (base === "epsilon" ? "\\varepsilon" : base === "phi" ? "\\varphi" : `\\${base}`) : base!;
  return `${b}${sub ? `_{${sub}}` : ""}${prime}`;
}

const startsWithNumber = (n: Node): boolean => n.k === "num" || n.k === "div" || ((n.k === "mul" || n.k === "pow" || n.k === "deg" || n.k === "pct" || n.k === "fact") && startsWithNumber(n.a));

/** LaTeX de lo que se entendió: la vista previa muestra dónde quedó cada paréntesis. */
export function toTex(n: Node): string {
  switch (n.k) {
    case "num": return n.raw.replace(/E([+-]?)0*(\d+)$/, (_, s: string, d: string) => `\\cdot 10^{${s === "-" ? "-" : ""}${d}}`);
    case "var": return nameTex(n.name);
    case "const": return n.name === "pi" ? "\\pi " : "e";
    case "neg": return `-${paren(n.a, 2)}`;
    case "abs": return `\\left|${toTex(n.a)}\\right|`;
    case "fact": return `${paren(n.a, 5)}!`;
    case "deg": return `${paren(n.a, 5)}^{\\circ}`;
    case "pct": return `${paren(n.a, 5)}\\%`;
    case "add": return `${toTex(n.a)}+${paren(n.b, 3)}`;
    case "sub": return `${toTex(n.a)}-${paren(n.b, 3)}`;
    case "mul": return `${paren(n.a, 3)}${startsWithNumber(n.b) ? "\\cdot " : "\\,"}${paren(n.b, 3)}`;
    case "div": return `\\frac{${toTex(n.a)}}{${toTex(n.b)}}`;
    case "pow": return `${n.a.k === "num" || n.a.k === "var" || n.a.k === "const" || n.a.k === "abs" ? toTex(n.a) : `\\left(${toTex(n.a)}\\right)`}^{${toTex(n.b)}}`;
    case "root": return `\\sqrt${n.n ? `[${toTex(n.n)}]` : ""}{${toTex(n.a)}}`;
    case "fn": return `${fnTex(n.name)}${n.base ? `_{${toTex(n.base)}}` : ""}\\left(${toTex(n.a)}\\right)`;
  }
}
