---
type: Plan
title: Plan — matemática y materias con cálculo
description: Corregir resultados y desarrollos sin IA, y escribir fórmulas con comodidad en el celular.
tags: [proyecto, plan, practica, matematica]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T15:20:00Z }
---

# Plan — matemática y materias con cálculo

Encargo del 2026-12-29: que matemática, física y otras materias con cálculo se estudien bien, sin repetir lo que ya hay.

## Lo que ya estaba cubierto

Fórmulas con KaTeX en toda la app, problemas con solución por pasos usados como pistas, «Ejemplos que se borran» y guía de generación para matemática y ciencias.

## Lo que faltaba

En los problemas la app no miraba la respuesta: había que escribir LaTeX o texto y autoevaluarse.

| Unidad | Qué hace | Dónde |
|---|---|---|
| WU-1 Corrector | Compara resultados equivalentes (fracción, decimal, unidades, expresiones, varias soluciones, constante de integración) y dice el tipo de error si lo sabe | `web/lib/math/{expr,units,answer}.ts` |
| WU-2 Desarrollo | Señala la primera línea que no equivale a la anterior o pierde una solución | `web/lib/math/work.ts` |
| WU-3 Escritura | Fila de símbolos y vista previa de cómo se lee lo escrito | `web/components/practice/math-field.tsx` |
| WU-4 Encaje | Ejercicios, preguntas de las técnicas, ejemplos que se borran y simulacros | `answer-check.tsx` y pantallas |
| WU-5 Generación | En los problemas, `back` lleva solo el resultado | `web/lib/study/core/practice.ts` |

## Decisiones

- Sin IA, sin dependencias nuevas y sin `eval`: todo corre en el navegador. Sin migración.
- Ante la duda no se corrige: si la respuesta es un texto, un intervalo, una desigualdad o una matriz, sigue la autoevaluación.
- La equivalencia se decide evaluando en varios puntos; no es una demostración algebraica.
- Redondeo: hasta 0,5 % de diferencia vale si hay decimales; hasta 2 % es «muy cerca» y no cuenta como fallo.
- `log` es base 10; los ángulos sin ° están en radianes.
- Acertar con más de una pista, o a la cuarta, se anota «A medias». La persona siempre puede cambiar la nota.

## Fuera de alcance

Matrices, desigualdades, intervalos, números complejos, dibujar gráficas y escribir a mano con el dedo.
