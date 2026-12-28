// Compila el proceso aislado de extracción a dist/sandbox-child.mjs: en la nube no hay tsx ni archivos .ts.
import { build } from "esbuild";

await build({
  entryPoints: ["lib/ingest/sandbox-child.ts"],
  outfile: "dist/sandbox-child.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["pdfjs-dist"], // carga su propio worker por ruta relativa: tiene que quedar sin empaquetar
  logLevel: "warning",
});
