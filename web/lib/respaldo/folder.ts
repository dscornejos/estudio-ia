import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BackupError, BASE_PREFIX, FILES_PREFIX, INDEX_PREFIX } from "./format";
import type { BackupStore } from "./store";

/** Los mismos respaldos, cifrados, en una carpeta: la copia que se baja a la computadora y las pruebas. */
export function folderStore(root: string): BackupStore {
  const path = (name: string) => join(root, ...name.split("/"));
  return {
    async list(prefix) {
      return [BASE_PREFIX, INDEX_PREFIX, FILES_PREFIX].filter((p) => p.startsWith(prefix) || prefix.startsWith(p)).flatMap((p) =>
        existsSync(path(p)) ? readdirSync(path(p)).filter((n) => !n.endsWith(".tmp")).map((n) => ({ name: p + n, size: statSync(path(p + n)).size })) : [],
      );
    },
    async read(name) {
      if (!existsSync(path(name))) throw new BackupError("no_esta");
      return readFileSync(path(name));
    },
    async write(name, data) {
      mkdirSync(dirname(path(name)), { recursive: true });
      writeFileSync(`${path(name)}.tmp`, data, { mode: 0o600 });
      renameSync(`${path(name)}.tmp`, path(name));
    },
    async remove(names) {
      for (const n of names) rmSync(path(n), { force: true });
    },
  };
}
