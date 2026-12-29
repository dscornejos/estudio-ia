---
type: Design Doc
title: Modelo de datos — Estudio IA
description: Entidades, relaciones, índices y aislamiento por fila de la app de estudio (Postgres + pgvector).
tags: [diseño, datos, erd]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T04:00:00Z }
---

# Modelo de datos

Base: Postgres gestionado (Supabase) con aislamiento por fila (RLS) y extensión `vector`. Extiende el modelo de la spec SDD de cuentas y archivos (`docs/spec/cuentas-archivos/design.md`): las tablas de cuentas, consentimientos, avisos de infracción, concesiones de soporte y auditoría se definen allí y no se repiten aquí.

## Reglas comunes

- Toda tabla de contenido lleva `owner_id uuid not null` = `auth.uid()` y una política RLS `owner_id = auth.uid()` para select, insert, update y delete. Sin excepciones en el MVP.
- Claves `uuid` (`gen_random_uuid()`); fechas `timestamptz` en UTC.
- Recursos de otra cuenta se comportan como inexistentes (404).
- Migraciones reversibles en `web/supabase/migrations/`, una por FU/DU.

## ERD

```mermaid
erDiagram
  users ||--o{ courses : tiene
  courses ||--o{ uploads : contiene
  uploads ||--|| upload_texts : "texto extraído"
  uploads ||--o{ chunks : trocea
  courses ||--o{ topics : organiza
  topics ||--o{ chunks : etiqueta
  courses ||--o| study_plans : "plan vigente"
  courses ||--o{ study_items : genera
  chunks ||--o{ study_items : "fuente de"
  study_items ||--o{ reviews : repaso
  courses ||--o{ mock_exams : simulacro
  mock_exams ||--o{ mock_questions : incluye
  study_items ||--o{ mock_questions : "pregunta"
  mock_exams ||--o{ mock_attempts : intento
  users ||--o{ llm_usage : consume
  courses ||--o{ tutor_threads : conversa
  tutor_threads ||--o{ tutor_messages : contiene
  uploads ||--o{ jobs : procesa

  courses { uuid id PK; uuid owner_id; text name; text subject_area; text language; timestamptz created_at }
  uploads { uuid id PK; uuid owner_id; uuid course_id FK; text file_name; text object_key; text mime; bigint bytes; text sha256; text kind; jsonb rights_declaration; text status; text error_code; int pages; int ocr_pages; int[] ocr_todo; timestamptz created_at; timestamptz processed_at }
  upload_texts { uuid upload_id PK; int page PK; uuid owner_id; text content; text source }
  chunks { uuid id PK; uuid owner_id; uuid course_id FK; uuid upload_id FK; uuid topic_id FK; int chunk_index; int page_start; int page_end; text content; tsvector fts }
  topics { uuid id PK; uuid owner_id; uuid course_id FK; text name; int position }
  study_plans { uuid id PK; uuid owner_id; uuid course_id FK; text subject; text domain; text level; text methodology_id; jsonb methods; text rationale; numeric confidence; bool fallback_used; text model; timestamptz edited_at; timestamptz created_at }
  study_items { uuid id PK; uuid owner_id; uuid course_id FK; uuid topic_id; uuid job_id; text type; text format; text origin; jsonb body; uuid source_chunk_id FK; uuid source_upload_id FK; int source_page; text source_quote; bool source_deleted; bool blocked; bool in_mock; text model; timestamptz created_at }
  reviews { bigint id PK; uuid owner_id; uuid study_item_id FK; int grade; numeric ease; int interval_days; int reps; timestamptz due_at; timestamptz reviewed_at; uuid client_id }
  mock_exams { uuid id PK; uuid owner_id; uuid course_id FK; uuid job_id; text title; jsonb blueprint; int time_limit_min; text_array warnings; timestamptz created_at }
  mock_questions { uuid id PK; uuid owner_id; uuid mock_exam_id FK; uuid study_item_id FK; int position; numeric points }
  mock_attempts { uuid id PK; uuid owner_id; uuid mock_exam_id FK; jsonb answers; jsonb grading; numeric score; numeric max_score; timestamptz started_at; timestamptz submitted_at; boolean late }
  tutor_threads { uuid id PK; uuid owner_id; uuid course_id FK; uuid study_item_id FK; text title; timestamptz updated_at }
  tutor_messages { uuid id PK; bigint seq; uuid thread_id FK; uuid owner_id; text role; text mode; text content; jsonb reply; text status; text error_code; uuid card_item_id FK }
  llm_usage { bigint id PK; uuid owner_id; text purpose; text model; int input_tokens; int output_tokens; timestamptz at }
  jobs { uuid id PK; uuid owner_id; text kind; uuid upload_id; uuid course_id; jsonb params; uuid result_ref; jsonb result; text status; int progress; int attempts; text last_error_code; timestamptz run_after; timestamptz locked_at }
```

## Entidades clave

| Tabla | Para qué | Notas |
|---|---|---|
| `courses` | Agrupa el material de una materia. | `subject_area` lo propone la IA (medicina, matemática, derecho...) y el estudiante lo puede corregir. |
| `uploads` | Archivo subido. | `kind` (spec): apuntes, libro, silabo, examen, otro. `status`: pendiente, recibido, procesando, listo, error, cuarentena, bloqueado. `error_code` estable (ver [ingesta.md](ingesta.md)). Sin `delete` directo del estudiante: se borra por la API, que borra también el original. |
| `upload_texts` | Texto extraído, una fila por página. | `source`: text u ocr. |
| `chunks` | Trozos de texto con página de origen. | Búsqueda por `fts` (configuración `spanish`) con `search_chunks()`; la columna `embedding` se añade al elegir proveedor de embeddings (P-014). Solo los escribe el worker. |
| `topics` | Temas del curso (del sílabo o detectados). | Base del progreso por tema. |
| `study_plans` | Metodología recomendada y su porqué. | El vigente es el más reciente. `methodology_id` y `methods` salen de la tabla determinista del núcleo; el estudiante corrige `subject` o `domain` y la API recalcula. Regenerar crea otro plan. |
| `study_items` | Flashcards, ejercicios y preguntas de simulacro. | `type`: flashcard, exercise, mcq, open. `body` = `{front, back, options, solution_steps, option_notes?, difficulty?}` (una nota por opción; dificultad 1-3). Un check exige archivo, página y cita salvo que el archivo se haya borrado (cero invención); reprocesar el archivo deja el trozo en null y conserva la cita. `in_mock`: pregunta de simulacro. Solo los escribe el worker; el estudiante bloquea o borra. |
| `reviews` | Historial de repaso espaciado. | Solo se escriben con `record_review(item, nota)` o por lotes con `record_reviews()` (`client_id`, único por cuenta, evita duplicados al reenviar), que calcula el SM-2 simplificado de `web/lib/study/scheduler.ts`. La vista `card_schedule` da el estado vigente de cada flashcard; una nueva vence al crearse. |
| `mock_exams` / `mock_questions` / `mock_attempts` | Simulacros, sus preguntas e intentos. | `blueprint`: formato inferido de exámenes pasados. `submit_attempt()` corrige las de opción múltiple; abiertas y ejercicios se autoevalúan con la respuesta modelo. La nota no la puede escribir el estudiante. `late`: enviado después de `time_limit_min` + 2 min (lo calcula el servidor); se corrige pero no cuenta para el progreso. Las preguntas bloqueadas no se corrigen. |
| `tutor_threads` / `tutor_messages` | Conversaciones con el tutor. La respuesta pendiente es su propia cola. | Escriben `ask_tutor()`, `retry_tutor_message()` y `save_tutor_card()`; la respuesta, solo el worker. Borrar un archivo quita sus citas. Ver [tutor.md](tutor.md). |
| `highlights` / `reading_positions` | Subrayados con nota, y página donde se quedó en cada archivo. | Escriben `create_highlight()`, `save_highlight_card()` y `save_reading_position()`; tipo y nota, el estudiante. Se borran con el archivo. Ver [lector.md](lector.md). |
| `practice_answers` | Historial de respuestas a ejercicios y simulacros, con puntaje 0-1. | Solo se escribe con `record_practice()`, `grade_open_answer()` o al enviar un intento (trigger). Vistas: `error_notebook` (sale tras dos aciertos separados ≥ 2 días) y `topic_strength`. `create_bank_mock()` arma simulacros sin IA; `enqueue_practice()` valida foco, tema y dificultad. |
| `learner_settings` / `learner_topics` | Ajustes de adaptación y correcciones del estudiante por tema. | `learn_since` y `since` marcan desde cuándo se cuenta. Vista `learner_events` une repasos y prácticas; `forget_learner()` borra lo aprendido. Ver [aprendizaje.md](aprendizaje.md). |
| `technique_sessions` | Una fila por sesión de una técnica: puntaje, ítems, duración y resultado por ítem. | Solo se escribe con `record_technique()`. |
| `diagrams` | Láminas: imagen, recuadros tapados y avance por recuadro. | La imagen va en el bucket privado `laminas`, cuenta en `storage_used()` y solo la escribe el servidor con `create_diagram()`. `regions` va en partes de 0 a 1 de la imagen. Se borra con su archivo de origen. Tope: 500 por cuenta. |
| `concept_maps` | Mapas conceptuales: conceptos, enlaces y última nota. | Hasta 60 conceptos y 120 enlaces; 500 mapas por cuenta. `x`, `y` solo si se movió a mano. |
| `topic_sheets` | Fichas de tema hechas con IA; vale la más nueva. | La escribe el servicio; `enqueue_sheet()` la pide. Al borrar un archivo, sus citas quedan como `{"deleted": true}`. |
| `llm_usage` | Tokens por usuario y propósito. | Alimenta el tope de gasto y el ledger de tokens. Sin contenido. |
| `jobs` | Cola de trabajos: `ingest` y generación (`plan`, `flashcards`, `exercises`, `mock`). | `claim_job()` con SKIP LOCKED (una generación sin señal del worker en 5 min se reasigna) y `claim_ingest_job()` solo para ingesta; reintentos con backoff; `cancel_generation()` y `resume_generation()` para el dueño; `enqueue_generation()` valida parámetros y es idempotente por materia y tipo; `result` solo cifras y códigos. |

## Índices

- `chunks (owner_id, upload_id)`, `chunks using gin (fts)`; `chunks using hnsw (embedding vector_cosine_ops)` cuando haya embeddings.
- `study_items (owner_id, course_id, type)`, `reviews (owner_id, due_at)`.
- `uploads (owner_id, course_id, created_at desc)`, `uploads (owner_id, sha256)` para detectar duplicados.
- `jobs (status, run_after)`.

## Borrado

Borrar un `upload` borra sus `chunks` y texto; los `study_items` que lo citan quedan con `source_deleted = true` y sin `source_quote` (spec REQ-016). Borrar un curso borra todo lo que cuelga de él.

## Tarjetas propias e importadas (20261229130000_tarjetas.sql)

- `study_items.origin` admite `propio` e `importado`, sin cita del material. `tags` (hasta 10) y `edited_at`.
- Escritura solo por `create_cards`, `update_card` y `bulk_cards`; lectura con `search_cards` y `card_tags` (permisos de quien llama, RLS). Decisiones en `planning/tarjetas.md`.
