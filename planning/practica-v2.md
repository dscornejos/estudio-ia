---
type: Plan
title: Plan — simulacros y ejercicios v2
description: Qué se mejora en simulacros, ejercicios y cuaderno de errores, y cómo se cuida la cuota de la IA.
tags: [proyecto, plan, practica]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-28T21:10:00Z }
---

# Plan — simulacros y ejercicios v2

Pedido de Diego (2026-12-28): mejorar toda la app con las ideas que hagan falta. Aquí, DU-04 y DU-05.

## Restricción que manda

El nivel gratuito de Gemini da unas 20 peticiones al día y cada una tarda. Antes, un simulacro de 20 preguntas sobre un
libro podía gastar 13. Objetivo: 2 (3 la primera vez, al leer el examen pasado) y dar práctica útil con 0.

## Unidades

| Unidad | Qué hace | Llamadas |
|---|---|---|
| WU-1 Imitar el examen | Infiere número y tipo de preguntas, reparto por tipo, peso por tema, dificultad y ritmo; lo guarda y lo reutiliza | 1 por conjunto de exámenes |
| WU-2 Generación de práctica | Elige páginas por tema y las rota; hasta 12 preguntas por llamada; cuotas por tema y tipo; guía por materia (casos clínicos, LaTeX, código); nota por cada opción | `ceil(n × 1,2 / 12)` |
| WU-3 Registro de práctica | Cada respuesta queda guardada; de ahí salen los temas flojos | 0 |
| WU-4 Cuaderno de errores | Entra lo fallado; sale con 2 aciertos seguidos, el segundo a los 2 días o más | 0 |
| WU-5 Simulacro con tus preguntas | Arma un simulacro con preguntas ya generadas: errores, temas flojos o mezcla | 0 |
| WU-6 Pantallas | Mapa de preguntas, marcar para revisar, guardado y reanudación, resultado por tema, autoevaluación, historial, enlace a la página de la fuente | 0 |

## Fuera de alcance

Corrección de respuestas abiertas con IA (gasta cuota), penalización por error, fórmula de dominio de la pestaña Progreso.

## Riesgos

- Los prompts nuevos no se han probado con el modelo real: la clave está solo en la laptop de Diego.
- Otros hilos editan `run.ts` y `pipeline.ts` a la vez: la lógica nueva va en `core/practice.ts` y en una migración que no
  redefine funciones existentes.
