import { describe, expect, it } from "vitest";
import { graphSchema, mapJson, regionsSchema } from "./boards";
import { addProposition, arrows, edgePoint, hiddenNodes, layout, mapFromSheet, relationsOf, suggestConcepts, wrap } from "./concept-map";
import { jpegSize } from "./jpeg";
import { boxBetween, cropPieces, findLabels, isBox, labelRegion, moveBox, pendingRegions, resizeBox, sessionRegions, type TextPiece } from "./occlusion";
import type { Graph } from "./boards";
import type { TechniqueItem } from "./technique-material";

const g = (...ps: [string, string, string][]): Graph =>
  ps.reduce<Graph>((acc, [a, t, b]) => {
    const r = addProposition(acc, a, t, b);
    if ("error" in r) throw new Error(r.error);
    return r;
  }, { nodes: [], links: [] });
const heart = g(["Corazón", "tiene", "Aurículas"], ["Corazón", "tiene", "Ventrículos"], ["Ventrículos", "expulsan sangre a", "Arterias"], ["Aurículas", "reciben sangre de", "Venas"]);

describe("recuadros", () => {
  it("se dibujan en cualquier dirección y no se salen", () => {
    expect(boxBetween(0.5, 0.5, -0.2, 1.4)).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
    expect(isBox(boxBetween(0.5, 0.5, 0.501, 0.9))).toBe(false);
  });
  it("mover y redimensionar respetan el borde", () => {
    const b = { x: 0.8, y: 0.1, w: 0.2, h: 0.1 };
    expect(moveBox(b, 0.5, -0.5)).toMatchObject({ x: 0.8, y: 0, w: 0.2 });
    expect(resizeBox(b, 1, -1).w).toBeCloseTo(0.2);
    expect(resizeBox(b, 0, -1).h).toBeGreaterThan(0);
  });
  it("la forma guardada rechaza ids repetidos y medidas fuera de la imagen", () => {
    const r = { id: "a", x: 0, y: 0, w: 0.1, h: 0.1, label: "" };
    expect(regionsSchema.safeParse([r, r]).success).toBe(false);
    expect(regionsSchema.safeParse([{ ...r, x: 1.2 }]).success).toBe(false);
  });
});

describe("rótulos de una página", () => {
  const p = (text: string, x: number, y: number, w = text.length * 0.01): TextPiece => ({ text, x, y, w, h: 0.015 });
  const page = [
    p("Aorta", 0.7, 0.2), p("Ventrículo", 0.1, 0.4), p("izquierdo", 0.205, 0.4),
    p("El corazón es un órgano muscular que bombea la sangre a todo el cuerpo", 0.1, 0.8), p("humano.", 0.1, 0.82), p("•", 0.5, 0.5),
  ];
  it("une los trozos de una línea y deja fuera los párrafos", () => {
    expect(findLabels(page).map((l) => l.text).sort()).toEqual(["Aorta", "Ventrículo izquierdo"]);
  });
  it("tapa el rótulo entero, con margen", () => {
    const r = labelRegion({ ...p("Aorta:", 0.7, 0.2) });
    expect(r.label).toBe("Aorta");
    expect(r.x).toBeLessThan(0.7);
    expect(r.x + r.w).toBeGreaterThan(0.76);
  });
  it("al recortar, las medidas pasan a ser del recorte", () => {
    const c = cropPieces(page, { x: 0.5, y: 0, w: 0.5, h: 0.4 });
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ text: "Aorta" });
    expect(c[0].x).toBeCloseTo(0.4);
    expect(c[0].y).toBeCloseTo(0.5);
  });
});

describe("sesión de una lámina", () => {
  const regions = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, x: 0, y: 0, w: 0.1, h: 0.1, label: "" }));
  const progress = Object.fromEntries(regions.slice(0, 22).map((r, i) => [r.id, { score: i === 0 ? 0 : 1, at: `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z` }]));
  it("entran siempre lo nuevo y lo fallado, y luego lo más antiguo", () => {
    const ids = sessionRegions(regions, progress).map((r) => r.id);
    expect(ids).toHaveLength(20);
    expect(ids).toEqual(expect.arrayContaining(["r0", "r22", "r23", "r24", "r1"]));
    expect(ids).not.toContain("r21");
  });
  it("cuenta lo que falta afirmar", () => expect(pendingRegions(regions, progress)).toBe(4));
});

describe("mapa conceptual", () => {
  it("no pasa del tope de relaciones que se puede guardar", () => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, text: `Concepto ${i}` }));
    const links = nodes.flatMap((a) => nodes.filter((b) => b !== a).map((b) => ({ id: `${a.id}${b.id}x`, from: a.id, to: b.id, text: "" }))).slice(0, 120);
    expect(addProposition({ nodes, links }, "Concepto 19", "va con", "Concepto 18")).toHaveProperty("error");
  });
  it("el artículo no hace otro concepto", () => {
    const r = addProposition(heart, "El corazón", "late por", "Un marcapasos") as Graph;
    expect(r.nodes).toHaveLength(heart.nodes.length + 1);
    expect(addProposition(heart, "La", "es", "Las venas")).not.toHaveProperty("error");
  });
  it("los enlaces escritos no se enciman aunque se crucen las flechas", () => {
    const x = g(["El corazón", "incluye", "Aurícula"], ["El corazón", "incluye", "Ventrículo"], ["Sístole", "bombea", "Sangre"], ["Sangre", "nutre", "Sístole"], ["Aorta", "sale de", "Ventrículo"]);
    const { nodes } = layout(x);
    const spots = arrows(x.links, nodes);
    expect(spots).toHaveLength(5);
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.tx - b.tx) >= ((a.text.length + b.text.length) * 7 + 12) / 2 || Math.abs(a.ty - b.ty) >= 18).toBe(true);
    }));
  });

  it("reutiliza conceptos aunque cambien tildes o mayúsculas", () => {
    const r = addProposition(heart, "corazon", "late por", "Nódulo sinusal") as Graph;
    expect(r.nodes).toHaveLength(6);
    expect(r.links).toHaveLength(5);
    expect(graphSchema.safeParse(r).success).toBe(true);
  });
  it("explica por qué no agrega", () => {
    expect(addProposition(heart, "", "", "")).toHaveProperty("error");
    expect(addProposition(heart, "Corazón", "", "corazón")).toHaveProperty("error");
    expect(addProposition(heart, "Corazón", "tiene", "Aurículas")).toHaveProperty("error");
    expect(addProposition(heart, "Corazón", "tiene", "")).toHaveProperty("error");
  });
  it("la misma pareja con otro enlace lo corrige, no lo duplica", () => {
    const r = addProposition(heart, "Corazón", "se divide en", "Aurículas") as Graph;
    expect(r.links).toHaveLength(4);
    expect(r.links[0].text).toBe("se divide en");
  });
  it("coloca por niveles, sin solaparse", () => {
    const l = layout(heart);
    const y = (t: string) => l.nodes.find((n) => n.text === t)!.cy;
    expect(y("Corazón")).toBeLessThan(y("Aurículas"));
    expect(y("Aurículas")).toBeLessThan(y("Venas"));
    for (const a of l.nodes) for (const b of l.nodes) if (a !== b) expect(Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.cy - b.cy) >= (a.h + b.h) / 2).toBe(true);
  });
  it("aguanta ciclos, conceptos sueltos, mapa vacío y uno movido encima de otro", () => {
    const loop = g(["A uno", "x", "B dos"], ["B dos", "y", "A uno"], ["Suelto", "", ""]);
    expect(layout(loop).nodes).toHaveLength(3);
    expect(layout({ nodes: [], links: [] })).toEqual({ nodes: [], width: 0, height: 0 });
    const top = layout(heart).nodes[0];
    const moved = { ...heart, nodes: heart.nodes.map((n) => (n.text === "Venas" ? { ...n, x: top.cx, y: top.cy } : n)) };
    const [a, b] = ["Corazón", "Venas"].map((t) => layout(moved).nodes.find((n) => n.text === t)!);
    expect(Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.cy - b.cy) >= (a.h + b.h) / 2).toBe(true);
  });
  it("las flechas llegan al borde", () => {
    const n = { ...layout(heart).nodes[0], cx: 100, cy: 100, w: 80, h: 40 };
    expect(edgePoint(n, 100, 300)).toEqual({ x: 100, y: 120 });
    expect(edgePoint(n, 300, 100)).toEqual({ x: 140, y: 100 });
  });
  it("oculta según el nivel y deja a la vista el concepto central", () => {
    const center = heart.nodes[0].id;
    expect(hiddenNodes(heart, "todos")).toHaveLength(4);
    expect(hiddenNodes(heart, "todos")).not.toContain(center);
    expect(hiddenNodes(heart, "pocos")).toHaveLength(1);
    expect(hiddenNodes({ nodes: heart.nodes, links: [] }, "todos")).toEqual([]);
  });
  it("cuenta en palabras las relaciones del hueco sin delatar otros", () => {
    const id = (t: string) => heart.nodes.find((n) => n.text === t)!.id;
    expect(relationsOf(heart, id("Ventrículos"), new Set([id("Ventrículos"), id("Arterias")]))).toEqual(["Corazón tiene ¿?", "¿? expulsan sangre a …"]);
  });
  it("parte los nombres largos", () => expect(wrap("Nódulo auriculoventricular derecho")).toEqual(["Nódulo", "auriculoventricular", "derecho"]));
  it("algo guardado con otra forma se lee vacío", () => {
    expect(mapJson({ id: "m", nodes: [{ id: "a", text: "x" }], links: [{ id: "l", from: "a", to: "zz", text: "" }], last_score: "0.500" })).toMatchObject({ graph: { nodes: [], links: [] }, last_score: 0.5 });
  });
});

describe("sugerencias sin IA", () => {
  const card = (back: string, quote = "") => ({ type: "flashcard", front: "¿?", back, blocked: false, source: quote ? { chunk_id: null, upload_id: "u", file_name: "a", page: 1, quote } : null }) as unknown as TechniqueItem;
  it("respuestas cortas o la palabra clave de la cita; ni cifras ni repetidos", () => {
    expect(suggestConcepts([card("nódulo sinusal."), card("Nodulo sinusal"), card("7,35"), card("Porque la mitocondria produce casi toda la energía", "En la célula eucariota la mitocondria produce energía")])).toEqual(["Nódulo sinusal", "Mitocondria produce energía"]);
  });
  it("arma un mapa con la tabla de la ficha", () => {
    const cell = (text: string) => ({ text, cite: 0 });
    const body = { cornell: [], summary: null, timeline: [], table: { title: "t", columns: ["Tipo 1", "Tipo 2"], rows: [{ aspect: "Causa", cells: [cell("Autoinmune"), cell("Resistencia a la insulina")] }, { aspect: "Edad", cells: [cell("x".repeat(90)), null] }] } };
    const m = mapFromSheet(body, "Diabetes")!;
    expect(m.links.map((l) => l.text)).toEqual(["incluye", "causa", "incluye", "causa"]);
    expect(mapFromSheet({ ...body, table: null }, "Diabetes")).toBeNull();
  });
});

describe("jpegSize", () => {
  const jpg = (...mid: number[]) => new Uint8Array([0xff, 0xd8, ...mid, 0xff, 0xd9]);
  const sof = [0xff, 0xc0, 0, 11, 8, 0x02, 0x58, 0x03, 0x20, 1, 1, 0x11, 0];
  it("lee las medidas tras otros marcadores", () => expect(jpegSize(jpg(0xff, 0xe0, 0, 4, 1, 1, ...sof))).toEqual({ width: 800, height: 600 }));
  it("rechaza lo que no es un JPEG entero", () => {
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(jpegSize(jpg(...sof).slice(0, -1))).toBeNull();
    expect(jpegSize(jpg(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11))).toBeNull();
  });
});
