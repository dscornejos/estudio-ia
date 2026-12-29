---
type: Design Doc
title: Velocidad y repaso sin conexión — Estudio IA
description: Cómo se agrupan las consultas, cómo se repasa sin internet y qué queda guardado en el dispositivo.
tags: [diseño, rendimiento, offline, privacidad]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T14:15:00Z }
---

# Velocidad y repaso sin conexión (DU-11)

## Velocidad

Medido en local con 5 cursos, 2000 tarjetas, 9000 repasos y 10 ms de espera por consulta. Tiempo del servidor en ms; no es una medición de la app publicada.

| Página | Antes | Después |
|---|---|---|
| Inicio | 1775 (39 consultas) | 175 (16) |
| Flashcards | 819 | 165 |
| Técnicas | 1035 | 176 |
| Cómo aprendes | 1006 | 159 |
| Plan | 1010 | 148 |
| Progreso | 142 | 105 |

- Las políticas RLS usan `(select auth.uid())`: se evalúa una vez por consulta y no una por fila. **Toda política nueva debe escribirse así.**
- `course_counts()`, `review_days()` y `learner_recent()` resuelven en la base lo que antes se bajaba por páginas de 1000 filas.
- KaTeX y las fuentes no se tocaron: no retrasan lo primero que se ve.

## Repaso sin conexión

Lo activa la persona por dispositivo (Flashcards o Mi cuenta). Vale para flashcards; tutor, ejercicios y simulacros necesitan conexión.

1. `GET /api/offline` baja lo que vence en 7 días, hasta 200 tarjetas por curso, primero lo que ya toca. Al repasar, las nuevas van después de los repasos.
2. `public/sw.js` guarda el código de la app y la página `/sin-conexion`. Nunca guarda páginas con datos ni respuestas de la API.
3. Toda respuesta, con o sin internet, entra primero en una cola del dispositivo y sale solo cuando el servidor contesta por ella.
4. `POST /api/reviews/sync` guarda por lotes. El identificador lo pone el dispositivo y es único por cuenta: reenviar no duplica.
5. Se envía la antigüedad de la respuesta, no la hora, y nunca es anterior a la última descarga: un reloj mal puesto no altera el calendario.

Una tarjeta respondida y sin enviar no vuelve a salir en el repaso (`components/offline/due-review.tsx`).

El ritmo de tarjetas nuevas es el mismo que con internet: `/api/offline` envía la meta diaria y lo ya hecho hoy, y el dispositivo descuenta lo que se responde sin conexión. Cumplida la meta, las nuevas que quedan se ofrecen como adelanto.

### Qué queda en el dispositivo

| Situación | Tarjetas | Respuestas por enviar |
|---|---|---|
| Cerrar sesión, sesión caducada u otra cuenta | se borran | se conservan: solo identificadores y nota |
| Vuelve la misma cuenta | se bajan de nuevo | se envían |
| Se apaga la opción | se borran, con el código guardado | se conservan hasta enviarse |

Las respuestas de una cuenta nunca se envían con la sesión de otra: la ruta compara y responde 409. Si Auth no contesta es 503 y no se borra nada. Sin internet, la app no puede saber que la sesión caducó: quien use el dispositivo desbloqueado ve esas tarjetas, y el interruptor lo advierte.

## Límites conocidos

- Si una tarjeta se responde sin conexión en un dispositivo y después en otro, la respuesta que llega tarde queda en el historial, pero la próxima fecha la decide la más reciente. No se recalculan las posteriores.
- Si el navegador no deja escribir, las respuestas viven en la página abierta y se avisa que no se cierre.
- Sin probar: teléfono físico, Safari e iOS (que puede borrar datos de sitios sin uso) y la app publicada.
