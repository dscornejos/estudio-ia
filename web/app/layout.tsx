import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Fuentes en el repo (licencia OFL): la app compila y corre sin internet.
const ui = localFont({ src: "./fonts/schibsted-grotesk-latin-wght-normal.woff2", weight: "400 900", variable: "--font-ui", display: "swap" });
const lectura = localFont({
  src: [
    { path: "./fonts/literata-latin-wght-normal.woff2", weight: "200 900", style: "normal" },
    { path: "./fonts/literata-latin-wght-italic.woff2", weight: "200 900", style: "italic" },
  ],
  variable: "--font-lectura",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Estudiora", template: "%s" },
  description: "Sube tu material y estudia con la metodología que mejor encaja con tu materia.",
  applicationName: "Estudiora",
  appleWebApp: { capable: true, title: "Estudiora" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eff5f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1f2d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${ui.variable} ${lectura.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* La app ya trae tema oscuro: Dark Reader no debe recolorearla encima (altera colores y la hidratación). */}
        <meta name="darkreader-lock" />
        {/* Aplica el tema elegido antes del primer pintado (texto fijo, sin datos del usuario). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/* Extensiones como Grammarly añaden atributos al body antes de que cargue React. */}
      <body className="flex min-h-full flex-col" suppressHydrationWarning>{children}</body>
    </html>
  );
}
