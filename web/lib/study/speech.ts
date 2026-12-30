/** Prepara tarjetas para leerlas en voz alta: idioma, voz, fórmulas a palabras y trozos cortos. */
import { splitMath } from "@/components/math-text";
import { isCard, type TechniqueItem } from "./technique-material";

export type Lang = "es" | "en";

const ES = new Set("el la los las de del que y en un una es son por para con se al qué cuál cómo su".split(" "));
const EN = new Set("the of and to is are what which how for with by from that does an its when".split(" "));

export function detectLang(text: string): Lang {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const count = (set: Set<string>) => words.filter((w) => set.has(w)).length;
  return count(EN) > count(ES) ? "en" : "es";
}

type VoiceLike = { lang: string; localService: boolean; voiceURI?: string };

/**
 * El iPhone ofrece en es-MX voces robóticas o de broma (Eloquence: Eddy, Grandma, Rocko…) junto a las
 * naturales (Paulina, Mónica): se usan solo si no hay otra. Las descargadas en mejor calidad ganan.
 */
function quality(v: VoiceLike): number {
  const uri = v.voiceURI?.toLowerCase() ?? "";
  if (/com\.apple\.(eloquence|speech\.synthesis)\./.test(uri)) return 2;
  return /premium|enhanced/.test(uri) ? 0 : 1;
}

/** Primero la calidad; luego español latino antes que otros y, a igualdad, la voz instalada en el equipo (funciona sin red). */
export function pickVoice<V extends VoiceLike>(voices: V[], lang: Lang, offline = false): V | null {
  const order = lang === "es" ? ["es-pe", "es-419", "es-mx", "es-us", "es-co", "es-ar", "es-cl"] : ["en-us", "en-gb"];
  // Android usa es_ES en vez de es-ES.
  const tag = (v: V) => v.lang.toLowerCase().replace("_", "-");
  const rank = (v: V) => quality(v) * 100 + (order.includes(tag(v)) ? order.indexOf(tag(v)) : order.length) * 2 + (v.localService ? 0 : 1);
  const mine = voices.filter((v) => tag(v).split("-")[0] === lang);
  // Sin red una voz remota no suena: si hay alguna instalada, se usa esa.
  const local = mine.filter((v) => v.localService);
  return (offline && local.length ? local : mine).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

const GREEK: Record<string, string> = {
  alpha: "alfa", beta: "beta", gamma: "gamma", delta: "delta", epsilon: "épsilon", varepsilon: "épsilon", theta: "theta", lambda: "lambda", mu: "mu", pi: "pi",
  rho: "ro", sigma: "sigma", tau: "tau", phi: "fi", varphi: "fi", omega: "omega",
};
const COMMANDS: Record<string, string> = {
  ...GREEK,
  ...Object.fromEntries(Object.entries(GREEK).map(([k, v]) => [k[0].toUpperCase() + k.slice(1), v])),
  cdot: "por", times: "por", div: "entre", pm: "más menos", leq: "menor o igual que", le: "menor o igual que", geq: "mayor o igual que", ge: "mayor o igual que",
  neq: "distinto de", ne: "distinto de", approx: "aproximadamente", to: "tiende a", rightarrow: "da", infty: "infinito", sin: "seno de", cos: "coseno de", tan: "tangente de",
  ln: "logaritmo natural de", log: "logaritmo de", circ: "grados", left: "", right: "", quad: "", qquad: "", Rightarrow: "entonces",
};
const MAX_TEX = 60;

/** Fórmula corta en palabras; null si leerla en voz alta no se entendería. */
export function texToWords(tex: string): string | null {
  let s = tex.trim();
  if (s.length > MAX_TEX) return null;
  s = s.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, " $1 ").replace(/\\[,;:! ]/g, " ").replace(/\\%/g, " por ciento ");
  s = s.replace(/\^\{?\\circ\}?/g, " grados ");
  for (let i = 0; i < 3; i++) {
    s = s
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, " $1 sobre $2 ")
      .replace(/\\sqrt\{([^{}]*)\}/g, " raíz de $1 ")
      .replace(/\^(?:\{([^{}]*)\}|(\w|[+-]))/g, (_, a, b) => {
        const e = (a ?? b).trim();
        return e === "2" ? " al cuadrado " : e === "3" ? " al cubo " : e === "+" ? " más " : e === "-" ? " menos " : ` elevado a ${e} `;
      })
      .replace(/_(?:\{([^{}]*)\}|(\w))/g, (_, a, b) => ` sub ${a ?? b} `);
  }
  let unknown = false;
  s = s.replace(/\\([a-zA-Z]+)/g, (_, c) => {
    if (!(c in COMMANDS)) unknown = true;
    return ` ${COMMANDS[c] ?? ""} `;
  });
  if (unknown || /[\\{}_^&|[\]]/.test(s)) return null;
  s = s
    .replace(/=/g, " igual a ").replace(/\+/g, " más ").replace(/[-−]/g, " menos ").replace(/\*/g, " por ").replace(/\//g, " sobre ")
    .replace(/</g, " menor que ").replace(/>/g, " mayor que ")
    // Sin espacio, "2ax" se leería como una palabra.
    .replace(/(\d)(?=[a-z])/gi, "$1 ");
  return s.replace(/\s+/g, " ").trim();
}

/** Signos sueltos fuera de fórmulas que las voces se saltan o leen mal. */
const SYMBOLS: [RegExp, string, string][] = [
  [/\s*(?:→|⇒|->)\s*/g, ", ", ", "],
  [/≥/g, " mayor o igual que ", " at least "],
  [/≤/g, " menor o igual que ", " at most "],
  [/≠/g, " distinto de ", " not equal to "],
  [/≈/g, " aproximadamente ", " approximately "],
  [/±/g, " más menos ", " plus or minus "],
  [/×/g, " por ", " times "],
  [/÷/g, " entre ", " divided by "],
  [/√/g, " raíz de ", " square root of "],
  [/↑/g, " aumenta ", " increased "],
  [/↓/g, " disminuye ", " decreased "],
  // Cargas de iones antes que las potencias: "Ca²⁺" no es "Ca al cuadrado".
  [/²⁺/g, " dos más ", " two plus "],
  [/²⁻/g, " dos menos ", " two minus "],
  [/³⁺/g, " tres más ", " three plus "],
  [/³⁻/g, " tres menos ", " three minus "],
  [/⁺/g, " más ", " plus "],
  [/⁻(?![¹²³⁰-⁹])/g, " menos ", " minus "],
  [/²/g, " al cuadrado ", " squared "],
  [/³/g, " al cubo ", " cubed "],
];

/** Texto listo para leer, o null si tiene código o una fórmula que no se puede decir. */
export function speakable(text: string, lang: Lang): string | null {
  if (text.includes("```")) return null;
  const out: string[] = [];
  for (const p of splitMath(text)) {
    if (!p.math) {
      out.push(SYMBOLS.reduce((t, [sign, es, en]) => t.replace(sign, lang === "es" ? es : en), p.value.replace(/[`*#]/g, " ")));
      continue;
    }
    // Las palabras de las fórmulas están en español: en inglés solo pasa lo que se lee tal cual.
    const w = lang === "es" ? texToWords(p.value) : /^[\w\s.,%]+$/.test(p.value) && !p.value.includes("_") ? p.value : null;
    if (w === null) return null;
    out.push(` ${w} `);
  }
  const s = out.join("").replace(/\s+/g, " ").replace(/\s+([.,;:?!)])/g, "$1").trim();
  return s || null;
}

/** Chrome corta en silencio las lecturas de unos 15 s: se lee por trozos, cortando donde se respira. */
export function chunkSpeech(text: string, max = 140): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    const cut = [/^[\s\S]*[.?!;:](?=\s)/, /^[\s\S]*,(?=\s)/, /^[\s\S]*(?=\s)/].map((r) => r.exec(head)?.[0].length ?? 0).find((n) => n > max / 4) || max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export type Spoken = { front: string; back: string; frontLang: Lang; backLang: Lang };

/** Las dos caras listas para leer, o null si alguna no se puede decir. */
export function spokenCard(front: string, back: string): Spoken | null {
  const frontLang = detectLang(front);
  // Una respuesta de una o dos palabras no delata su idioma: se usa el de la pregunta.
  const backLang = (back.match(/\p{L}+/gu) ?? []).length < 3 ? frontLang : detectLang(back);
  const f = speakable(front, frontLang);
  const b = speakable(back, backLang);
  return f && b ? { front: f, back: b, frontLang, backLang } : null;
}

export type AudioCard = Spoken & { item: TechniqueItem };

/** Tarjetas que se pueden escuchar, de la menos a la más firme, y cuántas quedaron fuera. */
export function audioQueue(items: TechniqueItem[]): { cards: AudioCard[]; excluded: number } {
  const all = items.filter((i) => isCard(i) && !i.blocked && i.back);
  const firmness = (i: TechniqueItem) => (i.schedule?.interval_days ?? 0) * 10 + (i.schedule?.ease ?? 2.5);
  const cards = all
    .sort((a, b) => firmness(a) - firmness(b))
    .flatMap((item) => {
      const spoken = spokenCard(item.front, item.back ?? "");
      return spoken ? [{ item, ...spoken }] : [];
    });
  return { cards, excluded: all.length - cards.length };
}
