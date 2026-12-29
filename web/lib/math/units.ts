/** Unidades de física, química, salud y dinero. Con ellas 2 km y 2000 m son la misma respuesta. */
export type Unit = { factor: number; dims: string; text: string };

type Dims = Record<string, number>;
type Def = [number, Dims];

const N: Dims = { kg: 1, m: 1, s: -2 };
const J: Dims = { kg: 1, m: 2, s: -2 };
const PA: Dims = { kg: 1, m: -1, s: -2 };
const V: Dims = { kg: 1, m: 2, s: -3, A: -1 };
const VOL: Dims = { m: 3 };

/** Admiten prefijo (k, m, µ…). */
const PREFIXED: Record<string, Def> = {
  m: [1, { m: 1 }], g: [1e-3, { kg: 1 }], s: [1, { s: 1 }], L: [1e-3, VOL], l: [1e-3, VOL], A: [1, { A: 1 }], K: [1, { K: 1 }], mol: [1, { mol: 1 }],
  N: [1, N], J: [1, J], W: [1, { ...J, s: -3 }], Pa: [1, PA], V: [1, V], Hz: [1, { s: -1 }], C: [1, { A: 1, s: 1 }], F: [1, { kg: -1, m: -2, s: 4, A: 2 }],
  T: [1, { kg: 1, s: -2, A: -1 }], Wb: [1, { kg: 1, m: 2, s: -2, A: -1 }], H: [1, { kg: 1, m: 2, s: -2, A: -2 }], Ω: [1, { kg: 1, m: 2, s: -3, A: -2 }], ohm: [1, { kg: 1, m: 2, s: -3, A: -2 }],
  eV: [1.602176634e-19, J], cal: [4.184, J], bar: [1e5, PA], M: [1000, { mol: 1, m: -3 }], Eq: [1, { Eq: 1 }], Osm: [1, { Osm: 1 }], U: [1, { U: 1 }], B: [1, { byte: 1 }],
};
const PLAIN: Record<string, Def> = {
  min: [60, { s: 1 }], h: [3600, { s: 1 }], hr: [3600, { s: 1 }], atm: [101325, PA], mmHg: [133.322, PA], psi: [6894.757, PA], rad: [1, {}], "°": [Math.PI / 180, {}], "%": [0.01, {}],
  "°C": [1, { C: 1 }], "°F": [1, { F: 1 }], rpm: [Math.PI / 30, { s: -1 }], rev: [2 * Math.PI, {}], lpm: [1, { latidos: 1 }], bit: [1 / 8, { byte: 1 }], UI: [1, { UI: 1 }], ha: [1e4, { m: 2 }], u: [1, { u: 1 }],
  soles: [1, { PEN: 1 }], sol: [1, { PEN: 1 }], PEN: [1, { PEN: 1 }], USD: [1, { USD: 1 }], dólares: [1, { USD: 1 }], euros: [1, { EUR: 1 }], "€": [1, { EUR: 1 }],
};
const WORDS: Record<string, string> = {
  metros: "m", metro: "m", segundos: "s", segundo: "s", horas: "h", hora: "h", minutos: "min", minuto: "min", litros: "L", litro: "L", gramos: "g", kilogramos: "kg", kilos: "kg", kilómetros: "km", kilometros: "km",
  centímetros: "cm", centimetros: "cm", newton: "N", newtons: "N", joule: "J", joules: "J", julios: "J", watts: "W", vatios: "W", voltios: "V", amperios: "A", ohmios: "Ω", moles: "mol", radianes: "rad", grados: "°", pascales: "Pa", seg: "s", Kg: "kg", KG: "kg", mts: "m", dolares: "dólares",
};
const PREFIX: Record<string, number> = { G: 1e9, M: 1e6, k: 1e3, h: 1e2, d: 1e-1, c: 1e-2, m: 1e-3, µ: 1e-6, μ: 1e-6, u: 1e-6, n: 1e-9, p: 1e-12 };

function lookup(name: string): Def | null {
  const n = Object.hasOwn(WORDS, name) ? WORDS[name] : name;
  if (Object.hasOwn(PLAIN, n)) return PLAIN[n];
  if (Object.hasOwn(PREFIXED, n)) return PREFIXED[n];
  const base = n.slice(1);
  return Object.hasOwn(PREFIX, n[0]) && Object.hasOwn(PREFIXED, base) ? [PREFIX[n[0]] * PREFIXED[base][0], PREFIXED[base][1]] : null;
}

/** Lee m/s^2, kg·m/s², J/(kg K), m s^-1. null si algo no es una unidad conocida. */
export function parseUnit(text: string): Unit | null {
  const s = text.replace(/\\mu(?![a-zA-Z])\s*/g, "µ").replace(/\\Omega(?![a-zA-Z])/g, "Ω").replace(/°\s+(?=[CF])/g, "°").replace(/\s*\/\s*/g, "/").trim();
  if (!s || s.length > 40) return null;
  const dims: Dims = {};
  let factor = 1;
  let i = 0;
  let sign = 1;
  let grouped = false;
  let any = false;
  while (i < s.length) {
    const rest = s.slice(i);
    if (/^[\s*.]/.test(rest)) {
      i++;
      continue;
    }
    if (rest[0] === "/") {
      if (!any) return null;
      sign = -1;
      i++;
      if (s[i] === "(" || s[i] === "{") {
        grouped = true;
        i++;
      }
      continue;
    }
    if (grouped && /^[)}]/.test(rest)) {
      grouped = false;
      sign = 1;
      i++;
      continue;
    }
    const m = /^(°[CF]?|%|€|[\p{L}µμΩ]+)\s*(?:\^\s*(?:\{\s*(-?\d)\s*\}|\(\s*(-?\d)\s*\)|(-?\d))|(\d))?/u.exec(rest);
    const def = m && lookup(m[1]);
    if (!m || !def) return null;
    const exp = Number(m[2] ?? m[3] ?? m[4] ?? m[5] ?? 1) * sign;
    factor *= def[0] ** exp;
    for (const [d, e] of Object.entries(def[1])) dims[d] = (dims[d] ?? 0) + e * exp;
    any = true;
    // m/s·kg es ambiguo, pero en la práctica solo lo que sigue a la barra divide.
    if (!grouped) sign = 1;
    i += m[0].length;
  }
  if (!any || grouped) return null;
  const key = Object.keys(dims).filter((d) => dims[d] !== 0).sort().map((d) => `${d}${dims[d]}`).join(" ");
  return { factor, dims: key, text: s };
}
