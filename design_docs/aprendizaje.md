---
type: Design Doc
title: Aprender del estudiante — Estudio IA
description: Qué deduce la app de cada estudiante, con cuántos datos, y qué cambia en sus repasos, práctica y semana.
tags: [diseño, aprendizaje, repaso]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T04:30:00Z }
---

# Aprender del estudiante (DU-09)

## Intención

La app usa lo que el estudiante ya hace (repasos, ejercicios, simulacros) para decidir cuándo repasa, qué practica y cómo. Dice por qué, dice cuándo no sabe, y se deja corregir o borrar. Se calcula sin IA: no gasta la cuota diaria del modelo.

## Qué deduce y cuándo lo sabe

Cada dato es «conocido» o «faltan N respuestas» (`Finding` en `web/lib/study/learner/profile.ts`). Nunca se muestra una conclusión con menos datos de los indicados.

| Dato | De dónde sale | Mínimo | Qué cambia |
|---|---|---|---|
| Memoria (materia y tema) | aciertos en repasos con intervalo de dos días o más, hechos a su tiempo | 15 repasos por materia, 10 por tema | la fecha del próximo repaso |
| Dominio por tema | acierto con más peso en lo reciente | 4 respuestas | temas de la semana, temas flojos, técnica |
| Por qué falla | botón «¿Qué pasó?» tras un fallo | 5 motivos | técnica recomendada; pista para tutor y generación |
| Seguridad y acierto | «Estoy seguro / Tengo dudas» antes de responder | 8 respuestas «seguro» (u 8 dudas acertadas) | orden del cuaderno de errores |
| Dificultad | últimas respuestas de práctica | 8 respuestas | nivel propuesto al generar |
| Mejor hora | acierto por franja, comparado con el promedio de su tipo de respuesta | dos franjas, tres días cada una y 25 respuestas | aviso en «qué toca hoy» |
| Duración | acierto al inicio y al final de la sesión | 3 sesiones de 5 min | tamaño de la sesión |

La hora y la duración solo se afirman si la diferencia supera 2,4 errores estándar, porque se comparan varias franjas a la vez.

## Modelo de memoria

La probabilidad de recordar a los `t` días es `0.9^(t / (m · base))`: `base` es el intervalo del calendario normal y `m` el factor personal. Se busca el `m` entre 0,5 y 1,6 que mejor explica los repasos, con una preferencia inicial por 1 (lognormal, desviación 0,25). El tema parte del valor de su materia. Con pocos datos `m` queda cerca de 1.

`reviews.base_days` guarda el intervalo sin ajustar, así el factor no se acumula de un repaso a otro. `reviews.reason` dice por qué quedó esa fecha: `normal`, `olvido` (antes), `memoria` (después) o `examen` (se adelanta). El motivo solo se muestra si el factor es ≤ 0,85 o ≥ 1,15.

Con un examen por delante, cada tarjeta tiene un día fijo en la semana previa (`exam_target()`), también las repasadas antes de poner la fecha: la vista `card_schedule` las adelanta sin tocar lo guardado, así que pasado el examen vuelven a su fecha. Acertar un repaso muy adelantado no hace crecer el intervalo ni cuenta como prueba de memoria.

En una sesión con cupo entran primero los repasos en riesgo; las tarjetas nunca vistas lo completan.

El cálculo de fechas vive en la base (`record_review()`, `personal_factor()`, `learner_memory_of()`); el resto, en reglas puras de `web/lib/study/learner/`.

## Control del estudiante

Página «Cómo aprendes» (`/estudio/{curso}/perfil`):

- Corregir un tema («me cuesta», «ya lo domino») manda sobre lo medido: cambia la selección de temas y anula el ajuste de fechas contrario.
- Empezar de cero un tema, o borrar todo lo aprendido. Las tarjetas, sus fechas y los resultados quedan igual; se borran correcciones, motivos y seguridad, y lo anterior deja de contar.
- Apagar por separado: fechas, sesión y semana, técnicas y dificultad.

## Privacidad

Todo está protegido por RLS y ninguna función acepta el identificador de otra persona. A la IA solo llega una frase general (por ejemplo, «suele confundir conceptos parecidos»), nunca cifras ni datos personales (`hint.ts`), y solo si el ajuste de práctica está encendido.

## Límites

- El factor supone que olvidar sigue una curva exponencial; no distingue tarjetas mal redactadas de temas difíciles.
- La mejor hora es una correlación: puede reflejar qué se estudia a esa hora.
- Sin probar con datos reales de semanas de uso.
