---
type: Plan
title: Plan — tarjetas propias e importación
description: Cómo se crean, buscan, importan y exportan las flashcards, y qué se dejó fuera.
tags: [proyecto, plan, flashcards]
status: draft
generated: { by: claude-code/sonnet-5.6, at: 2026-12-29T09:00:00Z }
---

# Tarjetas propias, búsqueda e importación

Pedido: crear y editar flashcards a mano, buscarlas y organizarlas, e importar y exportar mazos de Anki o CSV.

## Decisiones

- **Sin cita.** Las tarjetas propias (`origin='propio'`) e importadas (`'importado'`) no salen del material. Las de la IA siguen exigiendo cita; si se editan, se marcan como editadas y conservan la cita.
- **Organización.** Por el tema de la materia y por etiquetas libres. El mazo de Anki entra como etiqueta.
- **El archivo se lee en el navegador.** Al servidor solo llegan textos, por lotes de 200; no hay subida ni copia del mazo.
- **Contenido ajeno.** El HTML se reduce a texto plano (nunca se dibuja como HTML), las fórmulas van por KaTeX con `trust: false` y `maxSize`, y el lector de SQLite no ejecuta nada y comprueba cada acceso.
- **Topes.** 5000 tarjetas por importación, 20 000 por cuenta (o 10 millones de caracteres), anverso 2000 y reverso 4000 caracteres.
- **Reintentos.** Una tarjeta con el mismo anverso y reverso en la materia se salta.
- **Exportar.** CSV (con las celdas que parecen fórmulas neutralizadas) y texto que Anki importa con mazo y etiquetas. No se genera `.apkg`.
- **Sin compartir** mazos entre cuentas (spec de cuentas y archivos).

## Fuera de alcance

Imágenes y audios de los mazos, el calendario de repaso de Anki y las tarjetas de oclusión de imagen.

## Mazos de prueba

`web/lib/study/deck/__fixtures__/*.apkg` se generaron con la biblioteca oficial `anki` en sus dos formatos (antiguo y comprimido con zstd).
