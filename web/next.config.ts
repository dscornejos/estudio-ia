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
  partialPrefetching: true,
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
