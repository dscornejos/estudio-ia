/**
 * Lector mínimo de SQLite, solo para recorrer las tablas de una colección de Anki sin ejecutar nada
 * (formato: https://www.sqlite.org/fileformat.html). El archivo es ajeno: todo acceso se comprueba y
 * las páginas no se visitan dos veces.
 */
export type SqlValue = number | string | Uint8Array | null;
export type SqlRow = { rowid: number; values: SqlValue[] };

const MAX_PAYLOAD = 2 * 1024 * 1024;
const corrupt = () => new Error("sqlite: archivo dañado");

export class SqliteReader {
  private view: DataView;
  private pageSize: number;
  private usable: number;
  private tables = new Map<string, number>();
  private utf8 = new TextDecoder();
  /** Bytes de registros aún permitidos: muchas celdas apuntando a lo mismo no multiplican el archivo. */
  private budget: number;

  constructor(private bytes: Uint8Array) {
    if (bytes.length < 100 || this.utf8.decode(bytes.subarray(0, 15)) !== "SQLite format 3") throw corrupt();
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.budget = bytes.length * 2 + 65536;
    const size = this.view.getUint16(16);
    this.pageSize = size === 1 ? 65536 : size;
    this.usable = this.pageSize - bytes[20];
    if (this.pageSize < 512 || this.usable < 480 || this.view.getUint32(56) > 1) throw corrupt();
    for (const row of this.walk(1, 1000)) {
      const [type, name, , root] = row.values;
      if (type === "table" && typeof name === "string" && typeof root === "number") this.tables.set(name.toLowerCase(), root);
    }
  }

  has(table: string): boolean {
    return this.tables.has(table);
  }

  /** Filas de la tabla en orden de rowid, hasta limit, una a una. Sin esa tabla, ninguna. */
  *rows(table: string, limit: number): Generator<SqlRow> {
    const root = this.tables.get(table);
    if (root !== undefined) yield* this.walk(root, limit);
  }

  private *walk(root: number, limit: number): Generator<SqlRow> {
    const seen = new Set<number>();
    const stack = [root];
    let count = 0;
    while (stack.length) {
      const page = stack.pop()!;
      const start = (page - 1) * this.pageSize;
      if (page < 1 || seen.has(page) || start + this.pageSize > this.bytes.length) throw corrupt();
      seen.add(page);
      const head = start + (page === 1 ? 100 : 0);
      const kind = this.bytes[head];
      const cells = this.view.getUint16(head + 3);
      const pointers = head + (kind === 5 ? 12 : 8);
      if ((kind !== 5 && kind !== 13) || pointers + cells * 2 > start + this.pageSize) throw corrupt();
      const cellAt = (i: number) => {
        const offset = this.view.getUint16(pointers + i * 2);
        if (offset >= this.pageSize - 4) throw corrupt();
        return start + offset;
      };
      if (kind === 5) {
        // Interior: hijos de derecha a izquierda en la pila para salir en orden.
        stack.push(this.view.getUint32(head + 8));
        for (let i = cells - 1; i >= 0; i--) stack.push(this.view.getUint32(cellAt(i)));
        continue;
      }
      const used = new Set<number>();
      for (let i = 0; i < cells; i++) {
        if (count++ >= limit) return;
        let at = cellAt(i);
        if (used.has(at)) throw corrupt();
        used.add(at);
        const [length, a] = this.varint(at);
        const [rowid, b] = this.varint(at + a);
        at += a + b;
        this.budget -= length + 16;
        if (this.budget < 0) throw corrupt();
        yield { rowid, values: this.record(this.payload(at, length, start + this.pageSize)) };
      }
    }
  }

  private varint(at: number): [number, number] {
    let value = 0;
    for (let i = 0; i < 9; i++) {
      const byte = this.bytes[at + i];
      if (byte === undefined) throw corrupt();
      if (i === 8) return [value * 256 + byte, 9];
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) return [value, i + 1];
    }
    throw corrupt();
  }

  /** El contenido de una celda, siguiendo sus páginas de desbordamiento. */
  private payload(at: number, length: number, pageEnd: number): Uint8Array {
    if (length < 0 || length > MAX_PAYLOAD) throw corrupt();
    const max = this.usable - 35;
    let local = length;
    if (length > max) {
      const min = Math.floor(((this.usable - 12) * 32) / 255) - 23;
      const k = min + ((length - min) % (this.usable - 4));
      local = k <= max ? k : min;
    }
    if (at + local + (local < length ? 4 : 0) > pageEnd) throw corrupt();
    if (local === length) return this.bytes.subarray(at, at + length);
    const out = new Uint8Array(length);
    out.set(this.bytes.subarray(at, at + local));
    let done = local;
    let next = this.view.getUint32(at + local);
    const seen = new Set<number>();
    while (done < length) {
      const start = (next - 1) * this.pageSize;
      if (next < 1 || seen.has(next) || start + this.pageSize > this.bytes.length) throw corrupt();
      seen.add(next);
      const take = Math.min(this.usable - 4, length - done);
      out.set(this.bytes.subarray(start + 4, start + 4 + take), done);
      done += take;
      next = this.view.getUint32(start);
    }
    return out;
  }

  private record(data: Uint8Array): SqlValue[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let pos = 0;
    const varint = () => {
      let value = 0;
      for (let i = 0; i < 9; i++) {
        const byte = data[pos++];
        if (byte === undefined) throw corrupt();
        if (i === 8) return value * 256 + byte;
        value = value * 128 + (byte & 0x7f);
        if (byte < 0x80) return value;
      }
      throw corrupt();
    };
    const headerSize = varint();
    const types: number[] = [];
    while (pos < headerSize) types.push(varint());
    let at = headerSize;
    const take = (n: number) => {
      if (at + n > data.length) throw corrupt();
      at += n;
      return at - n;
    };
    return types.map((t): SqlValue => {
      if (t === 0) return null;
      if (t <= 6) {
        const n = [0, 1, 2, 3, 4, 6, 8][t];
        const from = take(n);
        let v = view.getInt8(from);
        for (let i = 1; i < n; i++) v = v * 256 + data[from + i];
        return v;
      }
      if (t === 7) return view.getFloat64(take(8));
      if (t === 8 || t === 9) return t - 8;
      if (t < 12) throw corrupt();
      const n = Math.floor((t - 12) / 2);
      const from = take(n);
      const slice = data.subarray(from, from + n);
      return t % 2 ? this.utf8.decode(slice) : slice;
    });
  }
}
