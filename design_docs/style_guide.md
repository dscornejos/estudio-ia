---
type: Design Doc
title: Guía de estilo — Estudio IA
description: Design system, tokens, tipografía y componentes base de la app de estudio.
tags: [diseño, estilo]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:00:00Z }
---

# Guía de estilo

- **Base:** Tailwind CSS 4 con tokens en `web/app/globals.css`; componentes propios accesibles. Elegir una librería de componentes queda en cola si hace falta.
- **Tipografía:** fuentes del sistema; texto base 16 px, interlineado 1.5; fórmulas con un renderizador de LaTeX en DU-05.
- **Color:** neutros zinc + un color de acento; contraste ≥ 4.5:1; modo oscuro por preferencia del sistema.
- **Componentes base:** botón, campo, tarjeta, pestañas, barra de progreso, aviso (info, error), estado vacío.
- **Tono:** español neutro, tuteo, frases cortas; los errores dicen qué pasó y qué hacer.
- **Accesibilidad:** WCAG 2.2 AA; navegación por teclado completa en el repaso de flashcards (atajos 1-4).
