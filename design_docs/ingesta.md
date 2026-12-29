---
type: Design Doc
title: Ingesta de material — Estudio IA
description: Flujo de subida en tres pasos, pipeline del worker, límites, búsqueda y lectura de escaneos y fotos.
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
4. Extracción en un proceso hijo (REQ-018): tipo por contenido, no por extensión (REQ-010); heap limitado, tiempo con `SIGKILL`, tope de páginas, tope de descompresión y de entradas en DOCX/PPTX, ecuaciones de Office a LaTeX, tablas por filas, notas de las diapositivas, XML con DTD o entidades rechazado, entorno sin secretos. Errores estables: `unsupported_type`, `old_office`, `encrypted`, `too_many_pages`, `decompression_limit`, `corrupt`, `timeout`, `out_of_memory`, `no_text`. Después, topes de texto: `too_much_text` (archivo) y `text_quota` (cuenta).
5. Texto por página en `upload_texts` (PDF: página; PPTX: diapositiva; DOCX: salto de página; TXT/MD: tramos de unos 3000 caracteres) y trozos de unos 3600 caracteres con 400 de solape en `chunks`, cada uno con `page_start` y `page_end` para citar.
6. Promoción del objeto al bucket `material` y estado `listo`. Si la persona borró el archivo mientras tanto, se borra el objeto.

Fallos transitorios: reintento con espera de 1, 2, 4 y 8 min; al quinto, `retry_exhausted`. La limpieza horaria borra reservas sin archivo de más de 24 h, objetos de staging de archivos en error y cuarentenas de más de 7 días. Ningún paso escribe contenido, nombres de archivo ni correos en logs.

## Búsqueda

`chunks.fts` es `to_tsvector('spanish', content)` con índice GIN; `search_chunks(course, query)` usa `websearch_to_tsquery` y devuelve trozo, archivo, páginas y un fragmento resaltado. Normaliza plurales y tildes del español; no une singular y plural en todos los casos (por ejemplo "cavidad" no encuentra "cavidades"). La búsqueda semántica llega con la columna `embedding` cuando se elija proveedor (P-014).

## Lectura de fotos y escaneos

Código: `web/lib/ocr/`. Migración `20261229190000_lectura_de_imagenes.sql`. Decide P-017.

La ingesta marca `needsOcr` en una página con menos de 20 caracteres, con poco texto sobre una imagen que la cubre (el sello de una app de escaneo) o cuyo texto se copia como basura. Esas páginas quedan en `uploads.ocr_todo`; al pasar el archivo a `listo`, un trigger encola un trabajo `ocr`.

1. **Lector local, siempre y sin gastar IA.** Tesseract con el modelo de español, en un proceso aislado. Corrige el giro, separa columnas y aguanta sombras. Solo guarda páginas de cuyo texto se puede fiar; las demás siguen en `ocr_todo`.
2. **IA, solo si la persona la pide.** El botón «Leer con IA» (`POST /api/uploads/{id}/ocr`) manda esas páginas al modelo con visión, 8 por llamada. Lo que no se entiende se marca `[ilegible]`: de ese texto salen tarjetas. Sin cuota, el trabajo se pausa y sigue cuando se renueva.
3. **Por tramos.** `save_ocr` guarda cada 8 páginas y el trabajo vuelve a la cola a los 45 s, así un libro escaneado no retiene a los demás.

Un archivo está `listo` antes de leerse: para estudiar cuenta cuando `text_chars > 0` (`course_counts`, `materialStatuses`). Un sello de menos de 20 caracteres no basta mientras queden todas las páginas por leer (`hasText`).

En el navegador, las fotos se pasan a JPEG y se juntan en un PDF, una página por foto. HEIC usa libheif sin WebAssembly (la CSP lo prohíbe) cuando el navegador no lo abre.

En la nube los archivos del lector se incluyen a mano en `next.config.ts` (`outputFileTracingIncludes`): si cambia la versión de `tesseract.js`, hay que comprobar que `dist/ocr-child.mjs` lea una página usando solo los archivos de `.next/server/app/api/jobs/run/route.js.nft.json`.

Medido con archivos hechos para la prueba: 1 a 5 s por página impresa. Sin verificar: letra a mano real con el modelo.

## Límite del plan de almacenamiento

En el plan gratuito de Supabase el tamaño máximo por archivo no puede pasar de 50 MB; en Pro llega a 500 GB[^limits]. Diego decidió (2026-12-14) usar **50 MB por archivo mientras el proyecto esté en el plan gratuito**; los 100 MB de REQ-011 vuelven al pasar a Pro. El valor está en la migración (buckets, `uploads.bytes`, `create_upload`) y en `MAX_UPLOAD_BYTES` / `MAX_BYTES` de `web/lib` y `web/components/material`.

[^faq]: Supabase, "Upload FAQ", tabla de caducidad: URL firmadas de subida, 2 horas. Consultado 2026-12-14.
[^limits]: Supabase, "File limits": "For Free projects, the limit can't exceed 50 MB"; Pro hasta 500 GB. Consultado 2026-12-14.
