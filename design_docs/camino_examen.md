---
type: Design Doc
title: Camino al examen — Estudiora
description: Cómo se reparte el tiempo que queda hasta un examen, qué pasa si hay atraso y qué se registra al terminar.
tags: [diseño, plan, examen]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T15:00:00Z }
---

# Camino al examen (DU-12)

## Intención

Un estudiante con fecha de examen abre la app y sabe qué hacer hoy, si le alcanza el tiempo y qué pasa si se atrasa. Une lo que ya existía (repasos, técnicas, ejercicios, simulacros, temas flojos); no añade una sección al menú: vive arriba en «Plan» y decide el siguiente paso de la portada. No usa IA.

## Enfoques

| Enfoque | Por qué sí o no |
|---|---|
| Guardar un calendario y editarlo | Hay que reconciliarlo con cada atraso, tema nuevo o borrado |
| **Calcularlo cada día** (elegido) | El atraso se reparte solo; no hay calendario que se quede viejo |
| Pedírselo a la IA | Gasta la cuota diaria y no se puede explicar ni probar |

El riesgo de calcularlo es que las tareas de hoy cambien mientras se hacen. Por eso el cálculo usa cómo estaba cada tema **al empezar el día** (`exam_state()`), y lo de hoy solo marca «hecho».

## Reglas (`web/lib/study/exam/path.ts`)

- **Tiempo:** minutos al día y días de la semana, por curso (45 min y todos los días si no se toca). Las tarjetas reservan hasta el 40 %; el resto son bloques de 20 min, como mucho cuatro.
- **Vueltas:** primero los temas que aún no se tocan para este examen, en el orden del material; luego los menos trabajados y más flojos. Un tema que cuesta vuelve, pero no antes de haber pasado por los demás, ni dos días seguidos si hay otro.
- **Cuántas veces:** nuevo o flojo, dos; lo flojo siempre pide una más; en camino, una; dominado, ninguna.
- **Simulacros:** dos días antes y uno por semana hacia atrás, hasta cuatro. Si se pasó el último, se recupera. Sin tres preguntas en el curso, no se propone.
- **Víspera y día del examen:** nada nuevo; repaso exprés.
- **Si no alcanza:** se dice, se nombran los temas que quedan fuera (los de menos material) y se ofrece el tiempo diario con el que cabrían.
- **Hecho:** tres ejercicios distintos del tema (o todos, si tiene menos) o una técnica terminada en ese tema.
- **Atraso:** se cuentan los días de estudio seguidos sin actividad, sin contar los de descanso.

Encaje con otras pantallas: con camino activo, las sugerencias de «Progreso» salen de él, para no proponer otra cosa. El simulacro del camino se puede hacer sin IA si el curso ya tiene al menos tres preguntas.

## Cierre

Pasada la fecha (o el mismo día, con «Ya lo di») se pregunta cómo fue, la nota si se sabe, qué temas costaron y una nota libre (`exam_results`, `close_exam()`). Los temas que costaron quedan como flojos en «Cómo aprendes», donde se pueden corregir. Poner otra fecha empieza un camino nuevo.

## Límites

- El peso de un tema se estima por cuánto material tiene, no por lo que pregunta el profesor.
- Los bloques son de 20 min fijos; no se mide cuánto tarda cada estudiante.
- Un solo examen por curso a la vez. Cada curso reparte su propio tiempo: no se suman entre cursos.
- Si el examen se aplaza y la fecha se cambia después de pasada, cuenta como examen nuevo.
- Con «Qué toca hoy y tu semana» apagado no hay camino, y la página lo dice.
