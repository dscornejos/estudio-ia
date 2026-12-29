// Copia a public/pdfjs/ lo que pdf.js carga por URL en el navegador: decodificadores de imágenes de escaneos
// (JBIG2 y JPEG 2000, versión sin WebAssembly porque la CSP no lo permite) y fuentes estándar.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(web, "node_modules", "pdfjs-dist");
const to = join(web, "public", "pdfjs");
mkdirSync(join(to, "wasm"), { recursive: true });
for (const f of readdirSync(join(from, "wasm"))) {
  if (f.endsWith("_nowasm_fallback.js") || f.startsWith("LICENSE")) cpSync(join(from, "wasm", f), join(to, "wasm", f));
}
cpSync(join(from, "standard_fonts"), join(to, "standard_fonts"), { recursive: true });
