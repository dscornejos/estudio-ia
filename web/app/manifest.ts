import type { MetadataRoute } from "next";

/** Permite instalar Estudiora en el celular o la computadora. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Estudiora",
    short_name: "Estudiora",
    description: "Estudia tu propio material con la metodología que mejor encaja con tu materia.",
    lang: "es",
    start_url: "/estudio",
    scope: "/",
    display: "standalone",
    background_color: "#0c0b1a",
    theme_color: "#0c0b1a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
