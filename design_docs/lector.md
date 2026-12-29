---
type: Design Doc
title: Lector del material
description: Leer, subrayar y anotar el material; flashcards y tutor desde un subrayado; citas que abren en su frase.
tags: [lector, subrayados, citas]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T09:10:00Z }
---

# Lector del material (DU-10)

Todo funciona sin IA. Solo «Preguntar al tutor» la usa, y deja el mensaje escrito sin enviarlo.

## Qué hace

- Muestra el texto de cada página. En un PDF, los renglones cortados se unen en párrafos para leer en el celular.
- **Original:** dibuja la página del PDF con sus figuras y fórmulas. Si la página no tiene texto (escaneada), se muestra directamente.
- **Subrayar:** seleccionando, o tocando oraciones (celular y teclado; 1, 2 y 3 eligen el tipo). Tipos: Importante, Para memorizar, No lo entiendo. Se distinguen también por la línea, no solo por el color.
- Cada subrayado admite nota, flashcards (pregunta y respuesta, o completar la frase) y pregunta al tutor.
- **Subrayados:** segunda pantalla de Material, con todos, por archivo y filtrables por tipo.
- Guarda la página donde se quedó en cada archivo.
- Las citas de flashcards, ejercicios, simulacros, técnicas y tutor abren la página con la frase marcada.

## Cómo

- **Posiciones:** la base cuenta caracteres Unicode y JavaScript, unidades UTF-16; `web/lib/reader/anchor.ts` convierte. El cliente manda posiciones y la base copia la frase, así que la cita es siempre literal. Si el texto cambia, el subrayado se reubica por su frase.
- **DOM:** `page-text.tsx` conserva en el DOM cada carácter, incluidos los que no se ven. Quitar alguno desplaza los subrayados.
- **Enlaces:** la frase va en el fragmento (`#cita=`), que no llega al servidor ni a sus registros. Usar `readerHref` y `highlightHref` (`web/lib/reader/link.ts`).
- **Pantallas ocultas:** con `cacheComponents`, Next guarda la pantalla y la muestra de nuevo con su estado. Al reaparecer manda la URL.
- **PDF:** `web/lib/pdf/browser.ts`, con pdf.js sin WebAssembly por la CSP. Pide trozos de 256 KB en vez del archivo entero. `scripts/pdf-assets.mjs` copia sus archivos a `public/pdfjs/` en `dev` y `build`.

## Datos

`highlights` y `reading_positions`, con RLS por dueño. Escriben `create_highlight`, `save_highlight_card` y `save_reading_position`; el estudiante solo cambia directamente el tipo y la nota. Borrar el archivo borra sus subrayados y conserva las flashcards sin cita. Migración `20261229120000_lector.sql`.

Límites: 1500 caracteres por subrayado, 2000 por nota, 10 000 subrayados por cuenta.

## Sin probar

Safari y teléfonos físicos, lector de pantalla, y descarga por trozos contra Supabase en la nube (si no la admite, baja el archivo entero).

## Fuera de alcance

Subrayar sobre la página original y reconocer el texto de las páginas escaneadas.
