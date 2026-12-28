import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // En dev la app se abre por 127.0.0.1 (SITE_URL); sin esto Next bloquea el WebSocket de HMR.
  allowedDevOrigins: ["127.0.0.1"],
  // /materias se unió a /estudio (P-019); los enlaces antiguos siguen funcionando.
  async redirects() {
    return [
      { source: "/materias", destination: "/estudio", permanent: false },
      { source: "/materias/:id", destination: "/estudio/:id/material", permanent: false },
      { source: "/materias/:id/archivos/:uploadId", destination: "/estudio/:id/archivos/:uploadId", permanent: false },
    ];
  },
  // Cabeceras de seguridad comunes; la política de contenido (CSP) la pone proxy.ts.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Los navegadores la ignoran por http, así que no afecta al desarrollo local.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  partialPrefetching: true,
  // Extracción en un proceso hijo cuando no hay worker aparte (lib/jobs/inline.ts): se lanza por ruta,
  // así que hay que incluir sus archivos a mano.
  outputFileTracingIncludes: {
    "/api/**": [
      "./dist/sandbox-child.mjs",
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdfjs-dist/legacy/build/pdf.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/@napi-rs/canvas/**",
      "./node_modules/@napi-rs/canvas-linux-x64-gnu/**",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
