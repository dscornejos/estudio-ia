import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Estudio IA",
  description: "Sube tu material y estudia con la metodología que mejor encaja con tu materia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
