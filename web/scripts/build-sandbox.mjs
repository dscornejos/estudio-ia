// Compila los procesos aislados (extracción y lectura de imágenes) a dist/: en la nube no hay tsx ni archivos .ts.
import { build } from "esbuild";

await build({
  entryPoints: { "sandbox-child": "lib/ingest/sandbox-child.ts", "ocr-child": "lib/ocr/child.ts" },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // Cargan sus propios archivos por ruta relativa: tienen que quedar sin empaquetar.
  external: ["pdfjs-dist", "tesseract.js", "@napi-rs/canvas"],
  logLevel: "warning",
});
