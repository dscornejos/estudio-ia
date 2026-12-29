/**
 * Lee una respuesta {"items": [...]} mientras llega y entrega cada objeto en cuanto se cierra.
 * Sirve para mostrar tarjetas al vuelo y para rescatar lo ya escrito si la respuesta se corta.
 */
import { parseCleanJson } from "../text/invisible";
export class ItemStream {
  private pos = 0;
  private start = -1;
  private depth = 0;
  private inString = false;
  private escaped = false;
  private opened = false;
  private closed = false;
  /** Objetos cerrados vistos hasta ahora (también los que no eran JSON válido). */
  count = 0;

  /** Recibe el texto acumulado y devuelve los objetos nuevos. */
  push(text: string): unknown[] {
    if (!this.opened) {
      const m = /"items"\s*:\s*\[/.exec(text);
      if (!m) return [];
      this.opened = true;
      this.pos = m.index + m[0].length;
    }
    const out: unknown[] = [];
    for (; this.pos < text.length && !this.closed; this.pos++) {
      const c = text[this.pos];
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (c === "\\") this.escaped = true;
        else if (c === '"') this.inString = false;
      } else if (c === '"') this.inString = true;
      else if (c === "{") {
        if (this.depth++ === 0) this.start = this.pos;
      } else if (c === "}") {
        if (--this.depth === 0) {
          this.count++;
          try {
            out.push(parseCleanJson(text.slice(this.start, this.pos + 1)));
          } catch {
            /* objeto roto: se omite */
          }
        }
      } else if (c === "]" && this.depth === 0) this.closed = true;
    }
    return out;
  }
}
