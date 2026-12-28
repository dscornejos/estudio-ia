---
type: Design Doc
title: Tutor del curso — Estudio IA
description: Tutor que responde solo con el material subido, con cita verificada; modos, búsqueda, cola y límites.
tags: [diseño, tutor, ia]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-28T21:30:00Z }
---

# Tutor del curso (DU-07)

## Intención

El estudiante pregunta dentro de un curso y recibe una respuesta que sale de su propio material, con archivo y página. Si el material no lo cubre, el tutor lo dice en vez de inventar.

| Modo | Qué hace |
|---|---|
| `explicar` | Responde por párrafos, cada uno con su cita. |
| `guiar` | No da la respuesta: una pista, la página donde mirar y una pregunta. "Muéstrame la respuesta" pasa a `explicar`. |
| `feynman` | El estudiante explica con sus palabras; el tutor señala lo que está bien, lo que falta y lo que es incorrecto, y pregunta por el hueco principal. |

Se abre desde la pestaña Tutor o desde una tarjeta, un ejercicio o una pregunta de simulacro ya corregida (`?item=<id>&opcion=<n>`; `opcion` es la posición de la opción elegida, así ningún contenido viaja en la URL).

## Decisiones

- **Una llamada al modelo por mensaje.** El nivel gratuito de Gemini es lento y tiene pocas peticiones diarias. La búsqueda es de Postgres, no del modelo, y la flashcard propuesta viene en la misma respuesta: guardarla no cuesta otra llamada.
- **Cola propia (`tutor_messages`), no `jobs`.** Una generación tarda minutos y el worker toma los trabajos de uno en uno. El tutor corre en un segundo bucle del mismo worker para no esperar detrás de ella. La pendiente es la propia fila del mensaje, así que recargar la página no pierde nada. En la nube no hay worker: con `JOBS_RUNNER=inline` la propia app toma el mensaje tras contestar la petición (`lib/tutor/inline.ts`).
- **Búsqueda por relevancia (`tutor_search`).** `search_chunks` exige todos los términos y una pregunta en lenguaje natural casi nunca los cumple. Aquí basta con alguno, los términos raros pesan más (IDF) y se buscan por prefijo ("cavidad" encuentra "cavidades"). La pregunta anterior y el ítem de partida aportan contexto con menos peso. Si sobran huecos se rellenan con el inicio del material: en un curso pequeño el modelo lo ve entero. La búsqueda semántica sigue pendiente (P-014).
- **Cero invención.** Cada cita se comprueba contra las páginas enviadas con el mismo verificador que las flashcards. Un párrafo sin cita comprobada se marca. Si ninguna cita se comprueba, la respuesta no se muestra: se dice que no hay respaldo y se enlazan las páginas más cercanas.
- **Citas cortas (REQ-032).** Hasta 50 palabras; se descarta un párrafo que copie más de 50 seguidas.
- **Borrar un archivo (REQ-016)** quita sus citas de las conversaciones guardadas.
- **Material y mensajes como datos (REQ-036).** Van entre etiquetas neutralizadas; la salida se valida con esquema.

- **Una respuesta no bloquea la conversación si el worker cae.** El worker renueva el mensaje cada minuto; a los 3 min sin renovarlo, otro lo retoma. Al detenerse, lo devuelve a la cola.
- **Cambio de tema.** Los tres mejores resultados de la búsqueda van por delante de las páginas ya citadas.

## Datos

`tutor_threads` (curso, ítem de partida opcional, título) y `tutor_messages` (rol, modo, texto del estudiante o respuesta en JSON, estado, código de error). RLS: solo el dueño lee y borra. Escribir pasa por `ask_tutor`, `retry_tutor_message` y `save_tutor_card`; la respuesta solo la escribe el worker. Migración `20261228224500_tutor.sql`.

Límites: 2000 caracteres por mensaje, una respuesta en curso por conversación y tres por cuenta, y el tope mensual de tokens de siempre (`llm_usage.purpose = 'tutor'`).

## Riesgos residuales

- Calidad de las respuestas, tiempos y cumplimiento del esquema con el modelo real: sin verificar hasta probar con la clave en la laptop de Diego.
- La búsqueda es léxica: una pregunta con sinónimos que el material no usa puede acabar en "no está".
- Una frase citada de verdad puede no respaldar del todo el párrafo que la acompaña; por eso la cita se muestra junto a él.
