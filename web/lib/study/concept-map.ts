/** Mapas conceptuales: colocar, sugerir conceptos y ocultar los que se practican. Puro, sin red ni IA. */
import type { SheetBody } from "./core/sheet";
import { MAX_LINKS, MAX_NODES, shortId, type Graph, type MapNode } from "./boards";
import { isCard, makeGap, plain, shuffle, type TechniqueItem } from "./technique-material";

const CHAR = 8.6;
const LINE = 22;
const MAX_LINE = 18;
const PAD_X = 28;
const PAD_Y = 22;
const GAP_X = 36;
const GAP_Y = 84;
/** Más conceptos que estos en un nivel pasan a otra fila: en el celular no caben tantos a lo ancho. */
const PER_ROW = 4;
const MARGIN = 16;

/** Parte un texto en renglones; una palabra que no cabe ocupa su propio renglón. */
export function wrap(text: string, max = MAX_LINE): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= max) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

export type Placed = MapNode & { lines: string[]; cx: number; cy: number; w: number; h: number };
export type Layout = { nodes: Placed[]; width: number; height: number };

/**
 * Coloca los conceptos por niveles, desde los que nadie señala hacia abajo. Los movidos a mano (con x e y)
 * se quedan en su sitio y los demás los esquivan.
 */
export function layout({ nodes, links }: Graph): Layout {
  const sized = nodes.map((n) => {
    const lines = wrap(n.text);
    return { ...n, lines, w: Math.max(60, Math.max(...lines.map((l) => l.length)) * CHAR + PAD_X), h: lines.length * LINE + PAD_Y };
  });
  const next = new Map(nodes.map((n) => [n.id, links.filter((l) => l.from === n.id).map((l) => l.to)]));
  const prev = new Map(nodes.map((n) => [n.id, links.filter((l) => l.to === n.id).map((l) => l.from)]));

  // Nivel = distancia a la raíz más cercana. En un ciclo sin raíz se empieza por el primero que falte.
  const level = new Map<string, number>();
  const visit = (roots: string[]) => {
    let row = roots.filter((r) => !level.has(r));
    row.forEach((r) => level.set(r, 0));
    for (let d = 1; row.length; d++) {
      row = [...new Set(row.flatMap((r) => next.get(r) ?? []))].filter((n) => !level.has(n));
      row.forEach((n) => level.set(n, d));
    }
  };
  visit(nodes.filter((n) => !prev.get(n.id)?.length).map((n) => n.id));
  for (const n of nodes) if (!level.has(n.id)) visit([n.id]);

  const rows: (typeof sized)[] = [];
  const order = new Map<string, number>();
  for (let d = 0; d <= Math.max(0, ...level.values()); d++) {
    // Cada concepto cerca de los que lo señalan, para que se crucen menos flechas.
    const weight = (n: MapNode) => {
      const from = (prev.get(n.id) ?? []).flatMap((p) => order.get(p) ?? []);
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0.5;
    };
    const row = sized.filter((n) => level.get(n.id) === d).map((n) => ({ n, k: weight(n) })).sort((a, b) => a.k - b.k).map((x) => x.n);
    row.forEach((n, i) => order.set(n.id, (i + 0.5) / row.length));
    for (let i = 0; i < row.length; i += PER_ROW) rows.push(row.slice(i, i + PER_ROW));
  }

  const widths = rows.map((r) => r.reduce((s, n) => s + n.w, 0) + GAP_X * Math.max(0, r.length - 1));
  const widest = Math.max(0, ...widths);
  const placed: Placed[] = sized.filter((n) => n.x !== undefined && n.y !== undefined).map((n) => ({ ...n, cx: n.x!, cy: n.y! }));
  const moved = placed.length > 0;
  let top = 0;
  rows.forEach((row, i) => {
    const h = Math.max(...row.map((n) => n.h));
    let left = (widest - widths[i]) / 2;
    for (const n of row) {
      if (n.x === undefined || n.y === undefined) {
        const p = { ...n, cx: left + n.w / 2, cy: top + h / 2 };
        // En un mapa ordenado a mano, lo nuevo aparece debajo del concepto con el que se unió.
        const near = moved && placed.find((o) => prev.get(n.id)?.includes(o.id) || next.get(n.id)?.includes(o.id));
        if (near) Object.assign(p, { cx: near.cx, cy: near.cy + (near.h + n.h) / 2 + GAP_Y });
        const hits = () => placed.find((o) => Math.abs(o.cx - p.cx) < (o.w + p.w) / 2 + 8 && Math.abs(o.cy - p.cy) < (o.h + p.h) / 2 + 8);
        for (let o = hits(); o; o = hits()) p.cx = o.cx + (o.w + p.w) / 2 + GAP_X;
        placed.push(p);
      }
      left += n.w + GAP_X;
    }
    top += h + GAP_Y;
  });
  if (!placed.length) return { nodes: [], width: 0, height: 0 };
  // Todo a coordenadas positivas: quien dibuja solo necesita el tamaño.
  const minX = Math.min(...placed.map((n) => n.cx - n.w / 2));
  const minY = Math.min(...placed.map((n) => n.cy - n.h / 2));
  const byId = new Map(placed.map((n) => [n.id, { ...n, cx: n.cx - minX + MARGIN, cy: n.cy - minY + MARGIN }]));
  const all = nodes.map((n) => byId.get(n.id)!);
  return { nodes: all, width: Math.max(...all.map((n) => n.cx + n.w / 2)) + MARGIN, height: Math.max(...all.map((n) => n.cy + n.h / 2)) + MARGIN };
}

export type Arrow = { id: string; path: string; text: string; tx: number; ty: number };

/**
 * Las flechas y dónde va escrito cada enlace: en la mitad si hay sitio y, si no, más cerca de una punta,
 * para que no se encime con otro enlace ni con un concepto.
 */
export function arrows(links: Graph["links"], nodes: Placed[]): Arrow[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const taken = nodes.map((n) => ({ x: n.cx, y: n.cy, w: n.w, h: n.h }));
  return links.flatMap((l) => {
    const [a, b] = [byId.get(l.from), byId.get(l.to)];
    if (!a || !b) return [];
    // Ida y vuelta entre los mismos dos: cada flecha se curva hacia su lado.
    const bend = links.some((o) => o.from === l.to && o.to === l.from) ? 34 : 0;
    const len = Math.hypot(b.cx - a.cx, b.cy - a.cy) || 1;
    const [mx, my] = [(a.cx + b.cx) / 2 - ((b.cy - a.cy) / len) * bend, (a.cy + b.cy) / 2 + ((b.cx - a.cx) / len) * bend];
    const [p, q] = [edgePoint(a, mx, my), edgePoint(b, mx, my)];
    const at = (t: number) => ({ x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * mx + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * my + t * t * q.y, w: l.text.length * 7 + 6, h: 18 });
    const spots = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8, 0.14, 0.86].map(at);
    const spot = spots.find((s) => !taken.some((o) => Math.abs(o.x - s.x) < (o.w + s.w) / 2 && Math.abs(o.y - s.y) < (o.h + s.h) / 2)) ?? spots[0];
    if (l.text) taken.push(spot);
    return { id: l.id, path: `M${p.x} ${p.y}Q${mx} ${my} ${q.x} ${q.y}`, text: l.text, tx: spot.x, ty: spot.y };
  });
}

/** Punto donde la recta hacia (tx, ty) sale del recuadro del concepto. */
export function edgePoint(n: Placed, tx: number, ty: number): { x: number; y: number } {
  const [dx, dy] = [tx - n.cx, ty - n.cy];
  const k = Math.min(dx ? n.w / 2 / Math.abs(dx) : Infinity, dy ? n.h / 2 / Math.abs(dy) : Infinity, 1);
  return { x: n.cx + dx * k, y: n.cy + dy * k };
}

/** «El corazón» y «corazón» son el mismo concepto. */
const key = (text: string) => plain(text.trim().replace(/\s+/g, " ")).replace(/^(el|la|los|las|un|una|unos|unas) (?=\S)/, "");
export const findNode = (g: Graph, text: string) => g.nodes.find((n) => key(n.text) === key(text));

/**
 * Agrega «concepto — enlace — concepto», reutilizando los que ya están. Sin destino, solo el concepto.
 * Devuelve el motivo si no se puede.
 */
export function addProposition(g: Graph, from: string, text: string, to: string): Graph | { error: string } {
  const clean = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 80);
  const [a, b, label] = [clean(from), clean(to), text.trim().replace(/\s+/g, " ").slice(0, 60)];
  if (!a) return { error: "Escribe el primer concepto." };
  if (!b && label) return { error: "Falta el segundo concepto." };
  if (key(a) === key(b)) return { error: "Los dos conceptos son el mismo." };
  const nodes = [...g.nodes];
  const idOf = (t: string) => {
    const found = findNode({ nodes, links: [] }, t);
    if (found) return found.id;
    const n = { id: shortId(), text: t };
    nodes.push(n);
    return n.id;
  };
  const f = idOf(a);
  if (!b) return nodes.length === g.nodes.length ? { error: "Ese concepto ya está en el mapa." } : nodes.length > MAX_NODES ? { error: `Un mapa llega hasta ${MAX_NODES} conceptos.` } : { nodes, links: g.links };
  const t = idOf(b);
  if (nodes.length > MAX_NODES) return { error: `Un mapa llega hasta ${MAX_NODES} conceptos.` };
  const same = g.links.find((l) => l.from === f && l.to === t);
  if (same) return same.text === label ? { error: "Esa relación ya está en el mapa." } : { nodes, links: g.links.map((l) => (l === same ? { ...l, text: label } : l)) };
  if (g.links.length >= MAX_LINKS) return { error: `Un mapa llega hasta ${MAX_LINKS} relaciones.` };
  return { nodes, links: [...g.links, { id: shortId(), from: f, to: t, text: label }] };
}

const MAX_TERM = 40;

/** Términos de las tarjetas que valen como concepto: respuestas cortas y la palabra clave de su cita. */
export function suggestConcepts(items: TechniqueItem[], max = 24): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (!isCard(it) || it.blocked) continue;
    const back = (it.back ?? "").trim().replace(/[.;,]+$/, "");
    const short = back && back.split(/\s+/).length <= 4 && back.length <= MAX_TERM && !/[$\\\n]/.test(back) ? back : null;
    const term = short ?? makeGap(it)?.answer;
    // Una cifra suelta no es un concepto.
    if (!term || term.length > MAX_TERM || !/\p{L}{3}/u.test(term) || seen.has(plain(term))) continue;
    seen.add(plain(term));
    out.push(term[0].toUpperCase() + term.slice(1));
    if (out.length >= max) break;
  }
  return out;
}

/** Mapa a partir de la tabla de la ficha del tema, que ya está guardada y citada. null si no da para uno. */
export function mapFromSheet(body: SheetBody, topic: string): Graph | null {
  if (!body.table) return null;
  let g: Graph = { nodes: [], links: [] };
  const add = (a: string, t: string, b: string) => {
    const r = addProposition(g, a, t, b);
    if (!("error" in r)) g = r;
  };
  const fits = (s: string) => s.length <= 60 && !/[$\\]/.test(s);
  body.table.columns.forEach((col, i) => {
    if (!fits(col)) return;
    add(topic.slice(0, 80), "incluye", col);
    for (const row of body.table!.rows) {
      const cell = row.cells[i];
      if (cell && fits(cell.text) && fits(row.aspect)) add(col, row.aspect.toLowerCase(), cell.text);
    }
  });
  return g.links.length >= 4 ? g : null;
}

export const LEVELS = [
  { id: "pocos", label: "Unos pocos", share: 0.34 },
  { id: "mitad", label: "La mitad", share: 0.5 },
  { id: "todos", label: "Casi todos", share: 1 },
] as const;
export type Level = (typeof LEVELS)[number]["id"];

/** Conceptos que se ocultan: solo los enlazados, y siempre queda a la vista el que más enlaces tiene. */
export function hiddenNodes(g: Graph, level: Level, random?: () => number): string[] {
  const degree = (id: string) => g.links.filter((l) => l.from === id || l.to === id).length;
  const linked = g.nodes.filter((n) => degree(n.id) > 0).sort((a, b) => degree(b.id) - degree(a.id));
  const pool = linked.slice(1);
  const n = Math.max(1, Math.round(pool.length * LEVELS.find((l) => l.id === level)!.share));
  return pool.length ? shuffle(pool, random).slice(0, n).map((x) => x.id) : [];
}

/** Lo que se dice de un concepto en el mapa, con los ocultos como hueco: es la pregunta en palabras. */
export function relationsOf(g: Graph, id: string, hidden: ReadonlySet<string>): string[] {
  const name = (n: string) => (n === id ? "¿?" : hidden.has(n) ? "…" : (g.nodes.find((x) => x.id === n)?.text ?? ""));
  return g.links.filter((l) => l.from === id || l.to === id).map((l) => `${name(l.from)} ${l.text || "→"} ${name(l.to)}`);
}
