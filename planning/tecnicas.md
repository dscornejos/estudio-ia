---
type: Plan
title: Plan — técnicas de estudio por materia
description: Qué técnicas ofrece cada curso, por qué se eligieron y qué se dejó fuera.
tags: [proyecto, plan, tecnicas]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T04:10:00Z }
---

# Plan — técnicas de estudio por materia

Pedido de Diego (2026-12-28): ampliar las opciones y técnicas de estudio. Criterio: pocas y completas, siempre con el
material propio y su cita, y sin gastar la cuota de la IA (unas 20 peticiones al día en el nivel gratuito).

| Técnica | Entrena | Usa | IA |
|---|---|---|---|
| Recuerdo libre | Evocar sin pistas | Tarjetas del tema | No |
| Sesión mixta | Reconocer qué método toca | Ejercicios de 2 o más temas | No |
| Ejemplos que se borran | Procedimientos | Problemas con solución por pasos | No |
| Caso por etapas | Decidir con datos incompletos | Casos clínicos | No |
| Completar frases | Términos y cifras | Citas literales de las tarjetas | No |
| Repaso exprés | Lo más flojo antes del examen | Errores pendientes y tarjetas | No |
| Repaso por audio | Evocar en voz alta | Tarjetas, con la voz del navegador | No |
| Ficha del tema | Organizar y comparar | Páginas del tema | 1 llamada por tema; queda guardada |

## Decisiones

- El catálogo vive en `web/lib/study/techniques.ts`: `fit` ordena por materia y `needs` dice qué material hace falta.
- Una técnica no mueve el calendario de flashcards. Las respuestas a ejercicios sí van a `practice_answers`; cada sesión, a `technique_sessions`.
- Las preguntas de un simulacro solo aparecen si ya se respondieron.
- Ficha: cada línea cita una frase literal; la que no se encuentra se descarta, igual que una fecha que no está en la página citada. Con menos de 3 apuntes no hay ficha.
- Recuerdo libre compara palabras, no significado: la persona corrige la marca.

## Fuera de alcance

Tapar partes de una imagen y mapas conceptuales: piden procesar imágenes o un editor propio. Van como propuesta.

## Sin verificar

Calidad de la ficha con el modelo real, voces de un teléfono físico y lector de pantalla.
