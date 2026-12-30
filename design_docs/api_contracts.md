---
type: Design Doc
title: Contratos de API — Estudio IA
description: Endpoints de la app de estudio, esquemas, autenticación y errores problem+json.
tags: [diseño, api]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T04:00:00Z }
---

# Contratos de API

Route Handlers del framework web bajo `/api`. Cuentas, archivos y privacidad siguen la tabla de interfaces de la spec SDD (`docs/spec/cuentas-archivos/design.md`); aquí se añaden los endpoints de estudio.

## Reglas comunes

- **Auth:** sesión por cookie del proveedor de identidad; toda ruta salvo `/api/health` y `/api/legal/takedown` exige sesión. Sin sesión → 401.
- **AuthZ:** RLS en la base y comprobación de `owner_id`; recurso ajeno → 404.
- **Errores:** `application/problem+json` con `type`, `title`, `status` y `detail` opcional; nunca trazas, SQL ni contenido del material.
- **Validación:** entradas validadas con esquema; 422 con la lista de campos inválidos.
- **Idempotencia:** `POST` que generan contenido aceptan `Idempotency-Key`.
- **Tope de gasto:** si el usuario superó su tope de tokens → 429 con `retry_after`.
- **Trabajos largos:** devuelven 202 con `job_id`; el cliente consulta `GET /api/jobs/{id}`.

## Endpoints

| Método y ruta | Cuerpo / respuesta | Errores | Unidad |
|---|---|---|---|
| `GET /api/health` | `{status, service, missing_config[]}` (status: ok o degraded) | 500 | FU-01 |
| `GET /api/courses` · `POST /api/courses` | `{name, language?}` → curso | 422 | DU-01 |
| `GET/PATCH/DELETE /api/courses/{id}` | curso; `PATCH {name?, subject_area?}` | 404, 422 | DU-01 |
| `POST /api/courses/{id}/uploads` | JSON `{file_name, bytes, kind, rights_accepted}` → 201 `{upload, upload_url}` (URL firmada a staging, 2 h; ver [ingesta.md](ingesta.md)) | 404, 413, 422, 429 (cuota) | FU-03 |
| `POST /api/uploads/{id}/complete` | tras el `PUT` del archivo → 202 `{upload, job_id}`; el tipo por contenido (antes 415) se informa como `error_code = unsupported_type` | 404, 409, 410 (reserva vencida) | FU-03 |
| `GET /api/courses/{id}/uploads` · `GET /api/uploads/{id}` | estado, `error_code`, páginas | 404 | DU-01 |
| `POST /api/uploads/{id}/ocr` | lee con IA las páginas de `ocr_todo` → 202 `{job_id}`; el avance va en `ocr` de `GET /api/courses/{id}/uploads` | 404, 409, 503 (sin IA) | FU-03 |
| `GET /api/uploads/{id}/text?page=N` | `{pages: [{page, content, source}], total_pages}` | 404, 409 (aún procesando) | FU-03 |
| `GET /api/uploads/{id}/download` | `{url, expires_in: 300}` URL firmada (REQ-013) | 404, 409 | FU-03 |
| `GET /api/courses/{id}/search?q=` | `{results: [{chunk_id, upload_id, file_name, page_start, page_end, snippet, snippet_parts}]}` | 404, 422 | FU-03 |
| `DELETE /api/uploads/{id}` | 204 | 404 | DU-01 |
| `POST /api/courses/{id}/plan` | → 202 `{job_id}`; genera (o regenera) el plan | 409 (sin material), 429 (tope mensual) | FU-06 |
| `GET /api/courses/{id}/plan` · `PATCH` | plan vigente `{subject, domain, level, methodology_id, methods, rationale, confidence, fallback_used, edited_at}`; `PATCH {subject?, domain?}` recalcula la metodología con la tabla, sin llamar al modelo | 404, 422 | FU-06 |
| `GET /api/courses/{id}/items?type=&job_id=&limit=&after=` | `{items: [ítem], next}` (`type`: `flashcard`, `exercise`, `mcq`, `open` o `practice` = todo menos flashcards; forma de abajo, con `source.file_name`); `job_id` = solo lo creado por ese trabajo; `after` = `next` de la página anterior; sin las preguntas de simulacro | 404, 422 | FU-06 |
| `GET /api/mocks/{id}` | simulacro con `questions[{position, points, item}]`, sin respuestas ni citas (`item.source = null`); omite las preguntas bloqueadas | 404 | FU-06 |
| `POST /api/courses/{id}/flashcards` | `{topic_id?, count≤50}` → 202 `{job_id}`; repetir la misma petición devuelve el mismo trabajo; otra distinta con una en curso → 409 | 409, 422, 429 | FU-06 |
| `GET /api/courses/{id}/reviews/due` | tarjetas pendientes hoy | — | DU-03 |
| `GET /api/courses/{id}/jobs?kind=` | `{job_id}` de la generación activa de ese tipo, o `null` | 404, 422 | FU-06 |
| `PATCH /api/study-items/{id}` | `{blocked}` → oculta o recupera un ítem propio | 404, 422 | DU-03 |
| `POST /api/reviews/sync` | `{user_id, reviews: [{id, card_id, grade, age_s}]}` (1 a 50) → `{results: [{id, status: guardada\|descartada, interval_days, reason}]}`; reenviar el mismo `id` no duplica ([rendimiento_offline.md](rendimiento_offline.md)) | 401, 409 (otra cuenta), 422, 503 | DU-11 |
| `GET /api/offline?user_id=` | tarjetas de los próximos 7 días para el dispositivo; con `check=1` solo confirma la cuenta (204) | 401, 409, 503 | DU-11 |
| `POST /api/study-items/{id}/reviews` | `{grade: 1-4}` → próxima fecha y `reason` (normal\|olvido\|memoria\|examen); la calcula `record_review()` en la base (SM-2 con ajuste personal, ver [aprendizaje.md](aprendizaje.md)) | 404, 422 | DU-03 |
| `POST /api/study-items/{id}/answers` | `{answer}` en opción múltiple (corrige la base) o `{self: 0\|0.5\|1}` en las demás, con `confidence?: seguro\|duda`; lo que no sale bien entra al cuaderno de errores | 404, 422 | DU-05 |
| `PATCH /api/study-items/{id}/answers` | `{answer_id, cause: no_sabia\|confundi\|procedimiento\|distraccion}` → anota por qué falló | 404, 422 | DU-09 |
| `POST /api/courses/{id}/mocks` | `{count≤60?, time_limit_min? (5-240), topic_id?, focus?: "flojos", difficulty?: basico\|intermedio\|avanzado, like_exam?: true}` → 202 `{job_id}`; `like_exam` copia la cantidad del examen pasado; sin examen pasado usa formato por materia y lo avisa en `result.warnings` | 409, 422, 429 | FU-06 |
| `GET /api/courses/{id}/mocks` | `{mocks: [{id, title, time_limit_min, warnings, created_at}]}`, el más nuevo primero | 404 | DU-04 |
| `POST /api/courses/{id}/mocks/from-bank` | `{source: errores\|flojos\|mezcla, count 3-60}` → 201 `{id}`: simulacro con preguntas que ya existen, sin usar IA | 404, 409 (menos de 3), 422 | DU-04 |
| `POST /api/mocks/{id}/attempts` | → 201 `{id, mock_exam_id, started_at}` | 404 | DU-04 |
| `GET /api/mocks/{id}/attempts` | intentos propios de ese simulacro y hora del servidor, para retomar uno abierto | 404 | DU-04 |
| `PUT /api/attempts/{id}` · `GET /api/attempts/{id}` | `PUT {answers: {<id ítem>: texto elegido o respuesta libre}}` (≤ 100) corrige y devuelve `{score, max_score, questions[{position, points, answer, correct (null = autoevaluar), item con back, solution_steps y source.quote}]}`; GET repite la corrección de un intento enviado | 404, 409 (ya enviado / aún no enviado), 422 | DU-04 |
| `POST /api/courses/{id}/tutor` | `{mode: explicar\|guiar\|feynman, text≤2000, thread_id?, item_id?}` → 202 `{thread_id, message_id}`; `item_id` solo al empezar una conversación | 404, 409 (sin material / el tutor aún responde), 422, 429 | DU-07 |
| `GET /api/courses/{id}/tutor` · `GET/DELETE /api/tutor/{id}` | conversaciones recientes · una conversación `{id, item, title, messages[{id, role, mode, text, status, error_code, card_saved, reply}]}`; se vuelve a pedir mientras el último mensaje esté `pendiente` o `en_curso`. `reply` se describe en `web/lib/tutor/types.ts` | 404 | DU-07 |
| `POST /api/tutor/messages/{id}/retry` | → 202; solo la última respuesta y solo si falló | 404, 409 | DU-07 |
| `POST /api/tutor/messages/{id}/card` | → `{item_id}`; guarda la flashcard propuesta sin llamar al modelo; idempotente | 404, 409 (el archivo citado ya no existe) | DU-07 |
| `GET/POST /api/uploads/{id}/highlights` | subrayados del archivo · `{page, start, end, kind: importante\|dato\|duda}` → 201 `{highlight}`; `start` y `end` cuentan caracteres Unicode de la página (máx. 1500) y la frase la copia la base | 404, 422, 429 | DU-10 |
| `PATCH/DELETE /api/highlights/{id}` | `{kind?, note?≤2000}` → `{highlight}` · 204 | 404, 422 | DU-10 |
| `POST /api/highlights/{id}/card` | `{front, back}` → 201 `{item_id}`; flashcard propia con el subrayado como cita, sin IA | 404, 422, 429 | DU-10 |
| `PUT /api/uploads/{id}/position` | `{page}` → 204; página donde se quedó leyendo | 404, 422 | DU-10 |
| `PATCH /api/attempts/{id}` | `{item_id, self: 0\|0.5\|1}` → autoevalúa una respuesta abierta de un intento enviado; no cambia la nota | 404, 409, 422 | DU-04 |
| `POST /api/courses/{id}/exercises` | `{topic_id?, count≤20, focus?: "flojos", difficulty?}` → 202 `{job_id}` | 409, 422, 429 | FU-06 |
| `GET /api/courses/{id}/practice` | `{topics: [{id, name, strength 0-1 o null, answers}], errors: {total, due}, has_past_exam}` | 404 | DU-05 |
| `POST /api/courses/{id}/techniques` | registra una sesión: `{technique, topic_id?, score 0-1 o null, items, duration_s, results: [{item_id, score}]≤200}` → 201 | 404, 422 | TEC |
| `GET /api/courses/{id}/sheets?topic_id=` | `{sheet: {id, created_at, body, sources} o null, job_id}`; `job_id` si se está creando | 404, 422 | TEC |
| `POST /api/courses/{id}/sheets` | `{topic_id}` → 202 `{job_id}`; una llamada a la IA | 404, 409, 422, 429 | TEC |
| `GET` / `POST /api/courses/{id}/diagrams` | lista `{diagrams}`; crear: `multipart` con `image` (JPEG ≤ 3 MB) y `meta` `{title, topic_id?, upload_id?, page?, regions?}` → 201 `{diagram}` | 404, 413, 415, 422 | TEC |
| `PATCH` / `DELETE /api/diagrams/{id}` | `{title?, topic_id?, regions?, results?: {recuadro: 0-1}}` → `{diagram}` / 204 | 404, 422, 503 | TEC |
| `GET /api/diagrams/{id}/image` | la imagen, solo para su dueño | 404 | TEC |
| `GET` / `POST /api/courses/{id}/maps` | lista `{maps}`; crear: `{title, topic_id?, graph?: {nodes, links}}` → 201 `{map}` | 404, 422 | TEC |
| `PATCH` / `DELETE /api/maps/{id}` | `{title?, topic_id?, graph?, score?: 0-1}` → `{map}` / 204 | 404, 422 | TEC |
| `GET /api/courses/{id}/errors` | `{errors, total}`: preguntas falladas que aún no se dominan (≤ 50), primero las que tocan | 404 | DU-05 |
| `GET /api/courses/{id}/progress` | dominio por tema, próximos repasos | 404 | DU-06 |
| `GET /api/jobs/{id}` | `{kind, status, progress, result_ref?, result?, error_code?, resume_at?}`; `resume_at` = cuándo sigue solo un trabajo en espera (por ejemplo, cuota diaria agotada); en generación `result = {created, discarded, warnings[], pages_without_text, requested?}` (en flashcards se llena mientras corre; aviso `incompleto` si se entregó menos) y `error_code` estable (`sin_texto`, `sin_items`, `llm_budget_exceeded`, `llm_not_configured`, `llm_*`, `db_unavailable` (se reintenta), `generation_failed`, `llm_interrupted` (respuesta cortada a medias), `cancelado`, `abandonado` (el worker cayó 5 veces)) | 404 | FU-03, FU-06 |
| `PATCH /api/jobs/{id}` | `{action: "cancel" \| "resume"}` → 204. `cancel` detiene una generación propia y conserva lo creado; `resume` reintenta ya una en espera | 404, 422 | FU-06 |

## Esquema de un ítem generado

Todo ítem que devuelve el generador cumple este contrato (validado antes de guardar):

```json
{
  "type": "flashcard | exercise | mcq | open",
  "format": "caso_clinico | problema | completar_hueco | ...",
  "origin": "extraido | inspirado",
  "front": "string",
  "back": "string (en mcq, igual a una de las opciones)",
  "options": ["string"],
  "solution_steps": ["string"],
  "source": { "chunk_id": "uuid", "upload_id": "uuid", "file_name": "string", "page": 12, "quote": "5-50 palabras y ≤ 300 caracteres de esa página" }
}
```

`source.chunk_id` debe ser un trozo del mismo dueño y curso, y `quote` debe aparecer en ese trozo; si no, el ítem se descarta. Ningún campo del ítem copia más de 50 palabras seguidas del material (REQ-032).

El generador (`web/lib/study/core`, FU-04) recibe texto por página (`SourcePage { sourceId, kind, page, text }`) y devuelve `source.source_id` con el `sourceId` que recibió; quien persiste lo guarda como `chunk_id` (o lo resuelve desde la página). Detalle en `web/lib/study/core/README.md`.

## Superficie agéntica

`ads.yaml` expone las mismas capacidades vía MCP/CLI `--json` (FU-05): `status`, `list_courses`, `generate_flashcards`, `due_reviews` (lectura y escritura acotadas al usuario autenticado; borrar es `destructive` con HITL).

## Tarjetas (flashcards)

| Método y ruta | Cuerpo o consulta | Respuesta |
|---|---|---|
| `GET /api/courses/{id}/cards` | `q`, `topic` (id o `ninguno`), `tag`, `hidden=1`, `offset` | `{cards, total, tags}` (50 por página) |
| `POST /api/courses/{id}/cards` | `{origin: propio\|importado, cards: [{front, back, tags?, topic_id?}]}` (≤ 200) | 201 `{created, skipped}`; 429 al pasar de 20 000 |
| `PATCH /api/study-items/{id}` | `{front, back, topic_id, tags}` (o `{blocked}`) | `{id}` |
| `DELETE /api/study-items/{id}` | solo flashcards | `{id}` |
| `POST /api/courses/{id}/cards/bulk` | `{ids (≤ 500), action: ocultar\|mostrar\|borrar\|mover\|etiquetar\|quitar_etiqueta, topic_id?, tag?}` | `{changed}` |
| `GET /api/courses/{id}/cards/export` | `format=csv\|anki` y los filtros de arriba | archivo descargable |

## Recordatorios

| Método y ruta | Cuerpo o consulta | Respuesta |
|---|---|---|
| `GET /api/reminders` | `endpoint` (opcional) | `{publicKey, hour, active}` |
| `POST /api/reminders` | `{subscription, hour}` | 201 `{ok}` |
| `PATCH /api/reminders` | `{hour}` (0–23, hora de Lima) | `{ok}` |
| `DELETE /api/reminders` | `{endpoint}` | `{ok}` |
| `POST /api/reminders/test` | `{endpoint}` | `{ok}`; 429 antes de 30 s |
| `POST /api/reminders/run` | `Authorization: Bearer` (solo el reloj de la base) | `{sent, failed}`; 404 sin el secreto |

Diseño: `recordatorios.md`.
