import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { clozeCards, DeckError, parseApkg } from "./apkg";
import { ankiHeader, ankiRow, CSV_HEADER, csvRow, decodeText, parseTextDeck } from "./csv";
import { safeTex } from "@/components/math-text";
import { cleanTags, htmlToText, MAX_BACK } from "./text";
import { batches } from "./upload";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url)));

describe.each(["legacy.apkg", "moderno.apkg"])("mazo de Anki real (%s)", (name) => {
  const report = parseApkg(fixture(name));
  const find = (front: string) => report.cards.find((c) => c.front.startsWith(front))!;

  it("lee notas, etiquetas y mazo como texto plano", () => {
    expect(find("¿Qué es la diástole?")).toEqual({ front: "¿Qué es la diástole?", back: "Relajación\ndel ventrículo & llenado", tags: ["Medicina · Cardio", "ciclo", "corazon"] });
  });
  it("conserva fórmulas y avisa de las imágenes", () => {
    expect(find("Energía").back).toBe("$E=mc^2$ y \\(a<b\\) (imagen o audio no importado)");
    expect(report.media).toBe(1);
  });
  it("crea la tarjeta invertida y una por hueco", () => {
    expect(find("dog").back).toBe("perro");
    expect(find("La […] está").back).toBe("mitral\n\nNota extra");
    expect(find("La mitral está a la [lado]").back).toBe("izquierda\n\nNota extra");
  });
  it("recorta lo enorme y lee muchas notas (varias páginas y desbordamiento)", () => {
    expect(find("Larga").back.length).toBe(MAX_BACK);
    expect(report.truncated).toBe(1);
    expect(report.cards).toHaveLength(407);
  });
});

describe("archivos que no son un mazo", () => {
  it.each([
    ["basura", strToU8("hola")],
    ["zip sin colección", zipSync({ "x.txt": strToU8("x") })],
    ["colección que no es SQLite", zipSync({ "collection.anki2": strToU8("x".repeat(200)) })],
    ["zstd roto", zipSync({ "collection.anki21b": strToU8("x".repeat(200)) })],
  ])("%s → mensaje claro", (_, bytes) => {
    expect(() => parseApkg(bytes)).toThrow(DeckError);
  });
  it("un mazo cortado o alterado no cuelga ni revienta", () => {
    const good = fixture("legacy.apkg");
    for (let i = 100; i < good.length; i += 997) {
      const bad = good.slice();
      bad[i] ^= 0xff;
      try {
        parseApkg(bad);
      } catch (e) {
        expect(e).toBeInstanceOf(DeckError);
      }
    }
  });
});

describe("texto y CSV", () => {
  it("detecta separador, cabecera y etiquetas", () => {
    const r = parseTextDeck('pregunta;respuesta;etiquetas\r\n"¿a;b?";"línea 1\nlínea ""2""";ciclo cardíaco, x\r\n;vacía;\r\n');
    expect(r.cards).toEqual([{ front: "¿a;b?", back: 'línea 1\nlínea "2"', tags: ["ciclo cardíaco", "x"] }]);
    expect(r.skipped).toBe(1);
  });
  it("sin cabecera usa las dos primeras columnas y respeta comas entre comillas", () => {
    expect(parseTextDeck('uno,"dos, y tres"\nuno,"dos, y tres"\n').cards).toEqual([{ front: "uno", back: "dos, y tres", tags: [] }]);
  });
  it("lee el texto que exporta Anki", () => {
    const r = parseTextDeck("#separator:tab\n#html:true\n#guid column:1\n#deck column:2\n#tags column:5\nabc\tBio::Celula\t<b>ATP</b>\tenergía<br>celular\tt1 t2\n");
    expect(r.cards).toEqual([{ front: "ATP", back: "energía\ncelular", tags: ["Bio · Celula", "t1", "t2"] }]);
  });
  it("decodifica un CSV de Excel en Windows-1252", () => {
    expect(decodeText(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe("año");
  });
  it("lo exportado vuelve igual, sin fórmulas activas", () => {
    const cards = [
      { front: "=HYPERLINK(\"x\")", back: "-5, y\n\"comillas\"", tags: ["dos palabras"], topic: "Álgebra" },
      { front: "# no es comentario", back: "$x^2$ < 3 & más", tags: [], topic: null },
    ];
    const csv = CSV_HEADER + cards.map(csvRow).join("");
    expect(csv).toContain("\"'=HYPERLINK");
    expect(parseTextDeck(csv).cards.map((c) => [c.front, c.back])).toEqual(cards.map((c) => [c.front, c.back]));
    const anki = parseTextDeck(ankiHeader("Cardio") + cards.map(ankiRow).join(""));
    expect(anki.cards[0]).toEqual({ front: cards[0].front, back: cards[0].back, tags: ["dos_palabras", "Álgebra", "Cardio"] });
    expect(anki.cards[1].back).toBe("\\(x^2\\) < 3 & más");
  });
  it("el HTML peligroso queda en nada", () => {
    expect(htmlToText('<script>alert(1)</script><a href="javascript:x" onclick="y">ok</a>&#x110000;')).toBe("ok");
  });
  it("huecos con pista y repetidos", () => {
    expect(clozeCards("{{c1::a}} y {{c1::b::p}}")).toEqual([{ front: "[…] y [p]", back: "a, b" }]);
  });
});

describe("lotes", () => {
  it("respetan la cantidad y el tamaño de la petición", () => {
    const small = batches(Array.from({ length: 450 }, (_, i) => ({ front: `${i}`, back: "x", tags: [] })));
    expect(small.map((b) => b.length)).toEqual([200, 200, 50]);
    const big = batches(Array.from({ length: 100 }, (_, i) => ({ front: `${i}`, back: "ñ".repeat(4000), tags: [] })));
    expect(big.every((b) => new TextEncoder().encode(JSON.stringify(b)).length < 750 * 1024)).toBe(true);
    expect(big.flat()).toHaveLength(100);
  });
});

describe("archivos hechos para hacer daño", () => {
  const fast = (run: () => unknown) => {
    const t = performance.now();
    run();
    expect(performance.now() - t).toBeLessThan(1000);
  };
  it("huecos, scripts y fórmulas sin cerrar no congelan la lectura", () => {
    fast(() => clozeCards("{{c1::a".repeat(4200)));
    for (const bit of ["<script", "<style ", "[sound:", "[$]", "[$$]", "<!--"]) fast(() => htmlToText(bit.repeat(30_000 / bit.length)));
  });
  it("las fórmulas con macros propias no se interpretan", () => {
    expect(safeTex("\\frac{a}{b} \\leq \\lambda")).toBe(true);
    for (const t of ["\\def\\a{x}", "\\newcommand{\\a}{x}", "\\gdef\\a{}", "x".repeat(1501)]) expect(safeTex(t)).toBe(false);
  });
  it("una etiqueta no parte un emoji ni lleva caracteres nulos", () => {
    const [tag] = cleanTags([`${"x".repeat(39)}🫀`]);
    expect(tag).toBe("x".repeat(39));
    expect(cleanTags(["a\u0000b\ud83e"])).toEqual(["ab"]);
  });
  it("nuestro CSV vuelve con sus etiquetas y sus tabuladores", () => {
    const csv = CSV_HEADER + csvRow({ front: "a\tb", back: "c", tags: ["dos palabras"], topic: null });
    expect(parseTextDeck(csv).cards).toEqual([{ front: "a b", back: "c", tags: ["dos palabras"] }]);
  });
});
