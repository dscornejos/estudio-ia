---
type: Design Doc
title: Ingesta de material — Estudio IA
description: Flujo de subida en tres pasos, pipeline del worker, límites, búsqueda y plan de OCR para escaneos e imágenes.
tags: [diseño, ingesta, ocr, almacenamiento]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T04:00:00Z }
sources:
  - id: supabase-file-limits
    resource: https://supabase.com/docs/guides/storage/uploads/file-limits
    title: Supabase Storage — File limits
  - id: supabase-upload-faq
    resource: https://supabase.com/docs/guides/storage/uploads/faq
    title: Supabase Storage — Upload FAQ
  - id: claude-pdf-support
    resource: https://platform.claude.com/docs/en/build-with-claude/pdf-support
    title: Claude Platform Docs — PDF support
stale_after: 2027-03-14T00:00:00Z
---

# Ingesta de material (FU-03)

Implementa REQ-010 a 016, 018 y 030 de la spec [cuentas-archivos](../docs/spec/cuentas-archivos/requirements.md). Código: `web/lib/ingest/`, `web/lib/material/`, `web/worker/ingest.ts`, `web/app/api/`, migración `web/supabase/migrations/20261214060000_material.sql`.

## Subida en tres pasos

Un archivo grande (hoy hasta 50 MB; 100 MB en Pro) no cabe en el cuerpo de una función serverless, así que el navegador sube directo al almacenamiento, pero solo a un área de staging privada (caso previsto en la spec, design.md, "Casos límite"):

1. `POST /api/courses/{id}/uploads` con `{file_name, bytes, kind, rights_accepted}`. La función SQL `create_upload` comprueba dueño de la materia, tamaño (50 MB hoy, ver abajo), `kind`, declaración de derechos para libro y examen, y cuota de 1 GB, con un bloqueo por cuenta para que dos subidas a la vez no la superen. Devuelve una URL firmada de subida al bucket `material-staging` (válida 2 h según Supabase[^faq]).
2. El navegador hace `PUT` del archivo a esa URL.
3. `POST /api/uploads/{id}/complete` → `mark_uploaded` pasa el archivo a `recibido` y encola un trabajo `ingest` → 202 `{upload, job_id}`. Una reserva de más de 2 h ya no cuenta para la cuota y no se puede completar (410).

## Pipeline del worker

`npm run worker` toma trabajos con `claim_job()` (`FOR UPDATE SKIP LOCKED`, varias réplicas posibles) y por cada archivo:

1. Descarga de staging y comprueba el tamaño real: más del límite → `too_large`; más que lo declarado → `size_mismatch` (evita saltarse la cuota).
2. SHA-256 y duplicados solo dentro de la misma cuenta (REQ-015) → `duplicate`.
3. Antimalware (REQ-014): EICAR siempre; ClamAV por INSTREAM con `CLAMAV_HOST`. Positivo → `cuarentena`, se borra a los 7 días. Con `CLAMAV_REQUIRED=true` y antivirus caído, se reintenta sin procesar. clamd necesita `StreamMaxLength` igual o mayor que el límite por archivo. En la nube, `ANTIVIRUS=vercel-sandbox` ([antivirus.md](antivirus.md)).
4. Extracción en un proceso hijo (REQ-018): tipo por contenido, no por extensión (REQ-010); heap limitado, tiempo con `SIGKILL`, tope de páginas, tope de descompresión y de entradas en DOCX/PPTX, XML con DTD o entidades rechazado, entorno sin secretos. Errores estables: `unsupported_type`, `encrypted`, `too_many_pages`, `decompression_limit`, `corrupt`, `timeout`, `out_of_memory`, `no_text`. Después, topes de texto: `too_much_text` (archivo) y `text_quota` (cuenta).
5. Texto por página en `upload_texts` (PDF: página; PPTX: diapositiva; DOCX: salto de página; TXT/MD: tramos de unos 3000 caracteres) y trozos de unos 3600 caracteres con 400 de solape en `chunks`, cada uno con `page_start` y `page_end` para citar.
6. Promoción del objeto al bucket `material` y estado `listo`. Si la persona borró el archivo mientras tanto, se borra el objeto.

Fallos transitorios: reintento con espera de 1, 2, 4 y 8 min; al quinto, `retry_exhausted`. La limpieza horaria borra reservas sin archivo de más de 24 h, objetos de staging de archivos en error y cuarentenas de más de 7 días. Ningún paso escribe contenido, nombres de archivo ni correos en logs.

## Búsqueda

`chunks.fts` es `to_tsvector('spanish', content)` con índice GIN; `search_chunks(course, query)` usa `websearch_to_tsquery` y devuelve trozo, archivo, páginas y un fragmento resaltado. Normaliza plurales y tildes del español; no une singular y plural en todos los casos (por ejemplo "cavidad" no encuentra "cavidades"). La búsqueda semántica llega con la columna `embedding` cuando se elija proveedor (P-014).

## Plan de OCR (escaneos, apuntes a mano, fotos)

Hoy una página sin capa de texto (menos de 20 caracteres) o una imagen PNG/JPG se marca `needsOcr`, no genera texto ni trozos y suma en `uploads.ocr_pages`; la interfaz avisa cuántas páginas quedan pendientes. Si todo el archivo es así, queda `listo` con `ocr_pages = pages`.

Siguiente paso, cuando la pasarela LLM (FU-04) esté fusionada:

1. Nuevo `jobs.kind = 'ocr'` encolado al terminar la ingesta si `ocr_pages > 0`.
2. El worker envía solo las páginas sin texto al modelo con visión a través de la pasarela (sin retención, REQ-035), en lotes por debajo de los límites de PDF de Claude: 128 MB por petición y 600 páginas (100 si el contexto es menor de 1M tokens)[^pdf]. Las páginas se mandan como PDF recortado o imagen; el prompt pide transcripción literal en Markdown, con fórmulas en LaTeX, y trata el contenido como dato (REQ-036).
3. Guarda el resultado en `upload_texts` con `source = 'ocr'`, rehace los trozos del archivo, registra tokens en `llm_usage` y aplica el tope de gasto (429 si se supera).
4. Riesgo RK-03: apuntes a mano y fórmulas deben probarse con material real de Diego antes de activar el OCR por defecto; si el costo por página es alto, OCR a pedido por archivo.

Alternativa sin LLM, si el costo pesa: Tesseract en el mismo proceso aislado (bueno con impreso, flojo con manuscrito y fórmulas). Queda como pendiente para decidir con números reales.

## Límite del plan de almacenamiento

En el plan gratuito de Supabase el tamaño máximo por archivo no puede pasar de 50 MB; en Pro llega a 500 GB[^limits]. Diego decidió (2026-12-14) usar **50 MB por archivo mientras el proyecto esté en el plan gratuito**; los 100 MB de REQ-011 vuelven al pasar a Pro. El valor está en la migración (buckets, `uploads.bytes`, `create_upload`) y en `MAX_UPLOAD_BYTES` / `MAX_BYTES` de `web/lib` y `web/components/material`.

[^faq]: Supabase, "Upload FAQ", tabla de caducidad: URL firmadas de subida, 2 horas. Consultado 2026-12-14.
[^pdf]: Claude Platform Docs, "PDF support", tabla de requisitos. Consultado 2026-12-14.
[^limits]: Supabase, "File limits": "For Free projects, the limit can't exceed 50 MB"; Pro hasta 500 GB. Consultado 2026-12-14.
