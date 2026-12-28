"use client";

import { LogoMark } from "@/components/brand";

/** Fallo del diseño raíz: reemplaza todo el documento, así que no puede contar con los estilos de la app. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0a1f2d", color: "#e6f0f2", fontFamily: "system-ui, sans-serif" }}>
        <title>Algo no salió bien · Estudiora</title>
        <main style={{ maxWidth: 420, padding: 24 }}>
          <LogoMark size={40} />
          <h1 style={{ fontSize: 24, margin: "16px 0 8px" }}>Algo no salió bien</h1>
          <p role="alert" style={{ lineHeight: 1.5, margin: "0 0 20px" }}>Tus datos están a salvo. Inténtalo de nuevo; si sigue fallando, vuelve en unos minutos.</p>
          <button type="button" onClick={() => retry()} style={{ font: "inherit", fontWeight: 700, padding: "10px 16px", border: 0, borderRadius: 8, background: "#45e0a0", color: "#0a1b28", cursor: "pointer" }}>
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
