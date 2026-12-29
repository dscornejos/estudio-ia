---
type: Design Doc
title: Guía de estilo — Estudiora
description: Design system, tokens, tipografía y componentes base de la app de estudio.
tags: [diseño, estilo]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-28T22:00:00Z }
---

# Guía de estilo

Idea: estudio + aurora. Un solo elemento llama la atención (la aurora de la semana) y lo demás se apoya en útiles de estudio reconocibles: cuadernos forrados con etiqueta, fichas de cartulina y resaltador.

- **Base:** Tailwind CSS 4 con tokens en `web/app/globals.css`. Clases compartidas en `web/components/styles.ts` (`btnPrimary`, `btnSecondary`, `btnDanger`, `linkBtn`, `field`, `card`, `muted`); úsalas en vez de repetir estilos.
- **Color:** noche petróleo, verde boreal como acento, franja magenta solo en detalles y amarillo resaltador para citas (`<mark>`). Las escalas `blue` y `violet` están re-mapeadas al verde y `zinc` a neutros petróleo. Superficies con `bg-surface`. Contraste mínimo 4.5:1 en claro y oscuro.
- **Tipografía:** Schibsted Grotesk para la voz de la app; Literata (`font-serif`) para lo que sale del material del estudiante: preguntas, respuestas, nombres de cursos, archivos y temas. Archivos en `web/app/fonts/` (licencia OFL). Texto base 16 px.
- **Aurora** (`components/aurora.tsx`): en la portada del día cada cortina es un día y su altura, lo repasado. En la entrada es ambiente. No se usa como adorno en otras pantallas.
- **Cuadernos** (`components/home/course-cover.tsx`): el color del forro depende del tipo de materia (`lib/study/covers.ts`).
- **Flashcards:** ficha con el tema arriba y una línea magenta; las calificaciones van en una sola fila al alcance del pulgar.
- **Navegación del curso:** menú al costado desde 1024 px; barra fija abajo en pantallas menores, con «Más» para lo que no entra. Una sección nueva se agrega en `course-tabs.tsx`, con su grupo (`material`, `practica` o `avance`). En un curso sin material, «Material» pasa a la barra.
- **Pegado abajo:** lo que se usa todo el tiempo (calificar, escribir al tutor) va `sticky bottom-(--barra)` con fondo `bg-background`; `--barra` es el alto de la barra del celular y vale 0 en pantallas anchas.
- **Sin distracciones:** `useFocusChrome(true)` oculta todo lo marcado con `data-chrome` (concentración, simulacro y técnicas en curso). Deja siempre una salida visible.
- **Cierre de una sesión:** `NightPanel` con una luz por tarjeta o pregunta; el resultado va también en texto.
- **Curso sin material:** envuelve la sección en `NeedsMaterial` (`components/study/first-material.tsx`): explica qué hace, muestra un ejemplo y lleva a subir material. No ofrezcas «Generar» si va a fallar.
- **Sesión de técnica:** `SessionBar` (salir, avance, reloj) mientras dura y `SessionEnd` con `values` al terminar; el botón para seguir va en `footAction`, siempre a la vista en el celular.
- **Menú del curso:** hasta 8 entradas. Una pantalla que pertenece a una sección existente no va al menú: se suma a `SectionTitle` (`components/study/section-title.tsx`), donde el título actual y el otro van lado a lado.
- **Listas largas:** una sola superficie con divisiones; tocar la fila abre lo que se puede hacer con ella. Filtros plegados y selección múltiple solo cuando se pide.
- **Lectura y edición:** en el celular el lector quita cabecera y menú (`useReadingChrome`) y pone su barra de páginas; al editar una lámina o un mapa manda su nombre, no el de la técnica (`data-tool-head`).
- **Generar con IA:** `GenerateButton` con `quiet` si la pantalla ya tiene algo que hacer; las opciones van plegadas y el costo, siempre a la vista en `note`.
- **Movimiento:** la aurora crece una vez al abrir; lo demás solo responde a una acción. Respeta `prefers-reduced-motion`.
- **Tono:** español neutro, tuteo, frases cortas; los errores dicen qué pasó y qué hacer. Sin etiquetas en mayúsculas ni emojis decorativos.
- **Accesibilidad:** WCAG 2.2 AA; objetivos táctiles de 44 px en botones y campos; navegación completa por teclado en el repaso (atajos 1 a 4).
