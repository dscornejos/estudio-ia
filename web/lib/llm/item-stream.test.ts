import { describe, expect, it } from "vitest";
import { ItemStream } from "./item-stream";

const full = JSON.stringify({ items: [{ front: 'llaves } y "comillas" \\ {', n: 1 }, { front: "b", nested: { a: [1, { b: 2 }] } }, { front: "c" }] });

describe("ItemStream", () => {
  it("entrega cada objeto en cuanto se cierra, sin repetir, aunque llegue de a un carácter", () => {
    const s = new ItemStream();
    const got: unknown[] = [];
    for (let i = 1; i <= full.length; i++) got.push(...s.push(full.slice(0, i)));
    expect(got).toEqual(JSON.parse(full).items);
  });
  it("de una respuesta cortada rescata solo los objetos completos", () => {
    const cut = full.slice(0, full.indexOf('"nested"') + 12);
    expect(new ItemStream().push(cut)).toHaveLength(1);
  });
  it("ignora texto sin la lista items y objetos rotos", () => {
    expect(new ItemStream().push('{"otra": [{"a":1}]}')).toEqual([]);
    expect(new ItemStream().push('{"items": [{a:1}, {"b":2}]}')).toEqual([{ b: 2 }]);
  });
});
