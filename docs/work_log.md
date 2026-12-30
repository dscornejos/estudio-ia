---
type: Work Log
title: Registro de trabajo
description: Registro cronológico por unidad: qué se produjo, qué se verificó, hallazgos y riesgos.
tags: [proyecto, stub]
status: draft
generated: { by: process:abm-migration, at: 2026-09-27T23:31:11Z }
---

# Work log

> Plantilla vacía del espacio de trabajo del ADS. Chronological record per unit: what was produced, what was verified (quality gate applied), findings, and residual risks. Updated after each unit — not later, not in batches.

## 2026-12-13 — init-project (planificación)

- Producido: START_PROJECT.md, methodology-map.md, planning/{requirements,scope,risks,questions,stack-options}.md, implementation/{user_units,task_tracker}.md, docs/project_memory.md.
- Verificado: `./abm check` → 15/15 OK.
- No hecho aún: design docs del perfil (data_model y api_contracts HIGH) — van tras confirmar stack.
- Riesgos residuales: precios y versiones del stack tomados del catálogo ABM sin re-verificar (no-verificado).

## 2026-12-14 — stack confirmado, design docs y FU-01

- Stack A confirmado por Diego (P-006 resuelto). Versiones verificadas en npm: next 16.5.1, @supabase/supabase-js 2.120.0, @supabase/ssr 0.12.7, supabase CLI 3.6.0, @anthropic-ai/sdk 1.20.0, vitest 5.1.2.
- Design docs: `design_docs/{data_model,api_contracts,architecture,ui_wireframes,style_guide}.md`.
- FU-01: `web/` (Next.js 16 + Tailwind 4 + Vitest), `GET /api/health` (sin valores de configuración), página de inicio en español con estado vacío, `web/supabase/` inicializado, CI `web-ci.yml`.
- Verificado: lint, typecheck, 7 tests, build y `npm start` → `/api/health` responde `degraded` con lo que falta; ruta inexistente 404; `./abm check` 15/15; markdownlint 0 errores.
- Hallazgos: la CLI de Supabase intenta enviar telemetría a un host externo (bloqueado aquí); `scripts/tests` tenía 1 fallo heredado de la plantilla ABM (`ProfileFilter` asumía `active_profile: null`); corregido.
- Riesgos residuales: Supabase local no se probó (requiere descargar imágenes de Docker); auth y migraciones van en FU-02/FU-03.

## 2026-12-14 — FU-02 cuentas y aislamiento (SDD)

- Spec aprobada por Diego (PR #1 de APP_Builder_MAC fusionado); copia final en `docs/spec/cuentas-archivos/`.
- Migración `web/supabase/migrations/20261214030000_cuentas.sql` (+ reversión): `profiles`, `consents` (historial) y vista `current_consents`, `support_grants` (72 h, revocable), `audit_log` de solo inserción con `audit()`, `is_operator()` con segundo factor, alta por trigger que exige edad 16+ y términos, límite de intentos `login_retry_after`/`login_failed` con claves HMAC.
- Web: registro, entrar, recuperar, cambiar contraseña (cierra otras sesiones), confirmar enlace, Mi cuenta (nombre y consentimiento opcional), salir, páginas legales en borrador; proxy de sesión; logs con lista blanca de campos.
- Config de identidad: confirmación de correo obligatoria, contraseña ≥ 10 con letras y números, cambio seguro de contraseña, enlaces de 30 min, TOTP habilitado.
- Verificado: tests SQL en Postgres 16 (14 bloques: alta, menor sin rastro, RLS 404, rol no editable, consentimientos, auditoría inmutable, concesiones, límite por par y global, operador con aal2, cascada); reversión y reaplicación; 18 tests unitarios; lint, tipos y build; humo con Playwright (validación, menor de 16 sin llamar al proveedor, servicio caído, /cuenta sin sesión → /entrar, enlace inválido, redirección abierta bloqueada).
- No verificado: flujo real contra Supabase (no hay Docker en este entorno): correo de confirmación, inicio de sesión, cambio de contraseña y formularios de Mi cuenta. Hash de contraseña y banderas de cookie las pone el proveedor; sin test propio.
- Riesgos residuales: términos y privacidad son borradores (DU-04, abogado); falta UI de cambio de correo y aviso al correo anterior por cambio de contraseña.

## 2026-12-14 · Pantallas de estudio (UI sobre datos simulados)

- Rutas `/estudio` (mis cursos) y `/estudio/[cursoId]/{material,flashcards,simulacro,ejercicios}`; datos tras la interfaz `StudyRepository` (`web/lib/study/`), hoy `mockRepository`. Repetición espaciada SM-2 simplificada en `scheduler.ts` (con tests).
- Verificado: lint, tipos, build, 5 tests nuevos; recorrido con Playwright (repaso con atajos, estado vacío, simulacro con corrección y cita, sin errores de consola).
- No verificado: lector de pantalla real; auditoría de contraste automatizada. Pendiente: `/estudio/<id inexistente>` devuelve 200 con la página no-encontrada (streaming); el progreso del repaso no se guarda (sin API de reviews).

## 2026-12-14 — FU-04 pasarela LLM + núcleo de estudio con IA

- Producido: `web/lib/llm/{types,anthropic,metered,usage-store,fake}.ts` (Claude por SDK oficial, `claude-opus-5-5` por rol y configurable, structured outputs, fallback del servidor, tope mensual por cuenta, registro de tokens); `web/lib/study/core/` (port a TypeScript del prototipo `examples/estudio-nucleo-ia`: clasificación, tabla dominio→metodología, flashcards, ejercicios, simulacros con formato de exámenes pasados, gate de citas por página); migración `llm_usage` + `llm_tokens_this_month()` con RLS, reversión y tests SQL.
- Interfaz de entrada: `SourcePage { sourceId, kind, page, text }` (texto por página). Sin escritura de ítems en la base: la hacen DU-03/04/05.
- Verificado: 68 tests unitarios con modelo simulado (`FakeLlm`), typecheck, lint; tests SQL en Postgres 16 (cuentas + llm_usage) y reversión/reaplicación. Revisión independiente (rol reviewer, contexto limpio): 12 hallazgos (4 medios), todos aplicados con test.
- No verificado: llamadas reales al modelo (no hay API key en el entorno); calidad pedagógica de la salida; forma exacta de `usage.iterations` con fallback (tomada de los tipos del SDK 1.20).
- Riesgos residuales: el tope de gasto no es atómico (puede pasarse por unas pocas llamadas en paralelo); cuotas reales por cuenta y precio por modelo pendientes de P-011.

## 2026-12-14 — integración de hilos paralelos

- Convenciones comunes enviadas a los hilos de material, IA y pantallas (tablas, RLS, migraciones, tests SQL, API, logs).
- `docs/guia-probar-supabase.md` + `web/scripts/env-local.sh`; redirección `http://127.0.0.1:3000/auth/confirm` permitida en la config local.
- Tracker: responsables por hilo y orden de fusión.

## 2026-12-14 — FU-02: arreglos tras probar con Supabase real

- Pruebas de la guía en la laptop de Diego (Supabase local, Mailpit): 10 de 12 pasan. Fallaban la 2 (el enlace de confirmación acababa en /entrar) y la 7 (la otra sesión seguía activa tras cambiar la contraseña).
- Arreglos: `currentUser()` valida con `getUser()` contra el servidor de Auth en lugar de `getClaims()`, y lo usan /cuenta, sus acciones, /actualizar-clave y `updatePassword` (REQ-008). `/auth/confirm` redirige sobre `SITE_URL` (`lib/auth/redirect.ts`), no sobre el host de la petición. Las cuentas usan `checkAuthEnv()` y ya no exigen `ANTHROPIC_API_KEY`. El enlace de recuperación lleva `flow=recovery`, para que con PKCE se registre `password_reset_request`. Se añade `connection()` antes de leer la sesión, para evitar el aviso de `Date.now()` con Cache Components.
- Verificado: lint, typecheck, 77 tests y build.
- No verificado: repetición de las 12 pruebas en la laptop (pendiente tras el merge).
- Riesgo residual: PostgREST acepta el JWT anterior hasta que caduca (1 h) si se le llama directamente con él; la app ya no lo usa tras validar con `getUser()`.

## 2026-12-14 — FU-03 subida e ingesta de material

- Migración `20261214060000_material.sql` (+ reversión): `courses`, `topics`, `uploads`, `upload_texts` por página, `chunks` con FTS en español, `jobs`; buckets privados `material-staging` y `material`; `create_upload` (cuota de 1 GB atómica), `mark_uploaded`, `claim_job`, `search_chunks`, `my_storage`. Sin delete directo del estudiante (lo hace la API con el almacenamiento).
- Subida en 3 pasos con URL firmada a staging; worker `npm run worker`: tamaño real, duplicados por cuenta, ClamAV/EICAR, extracción aislada (PDF, DOCX, PPTX, TXT, MD, PNG, JPG), troceo con páginas, promoción, reintentos y limpieza. API de materias, archivos, texto, descarga, búsqueda y trabajos; pantallas `/materias`.
- Verificado: 71 tests unitarios, tests SQL en Postgres 16 (cuota, 404 entre cuentas, operador sin acceso, cascada, dedup, reserva vencida, temas ajenos), reversión, lint, tipos y build. Revisión independiente: 3 altos, 3 medios y 3 bajos, todos corregidos (delete directo, reserva tardía, NUL, staging huérfano, clamd, duplicado tras fallo).
- No verificado: contra Supabase real (sin Docker): subida firmada, `move` entre buckets y descarga firmada; ClamAV real; OCR (planificado en `design_docs/ingesta.md`).
- Límite por archivo: 50 MB mientras Supabase esté en plan gratuito (decisión de Diego, 2026-12-14); 100 MB al pasar a Pro.
- Riesgos residuales: el modelo de permisos de Node no funciona con tsx en el hijo, el aislamiento de red del extractor debe darlo el despliegue.

## 2026-12-14 — FU-03 arreglos tras probar con Supabase real

- Prueba en la laptop de Diego (hilo integrador): subida, texto por página, descarga, búsqueda, escaneo con aviso de OCR, .exe renombrado, > 50 MB, declaración de derechos y borrado pasan; EICAR no se probó (lo bloqueó el antivirus del equipo).
- Arreglos: `search_chunks` devuelve `match_page` (primera página del trozo cuyo texto contiene la consulta) y la búsqueda enlaza a esa página; `connection()` antes de leer la sesión en `/materias` (aviso de `Date.now()` con Cache Components).
- Verificado: tests SQL (incluye página exacta), reversión, 131 tests, lint, tipos, build y `next dev` sin avisos en las tres pantallas.

## 2026-12-14 — FU-05 superficie agéntica

- `ops/mcp_server.py`: cliente MCP/CLI (stdlib) sobre la API HTTP: `status`, `list_courses`, `list_uploads`, `search_material` (lectura) y `create_course` (escritura, dry_run por defecto). Autenticación con la cookie de sesión de la propia persona (`ESTUDIO_SESSION_COOKIE`, solo entorno); mismo alcance que ella por RLS.
- `ads.yaml` completado (capacidades, auth, portabilidad), skill `operate-estudio-ia`, `docs/exit-plan.md`; `abm sync` regeneró los adaptadores.
- Verificado: `./abm ads-check` 0 errores; `./abm agent-conformance` 12 pasos, 0 fallan; CLI contra un servidor HTTP simulado (200, 401, falta de cookie, UUID inválido).
- No verificado: contra la app real con Supabase (sin Docker en este entorno).
- Decisión: sin migraciones ni cambios de auth en la app. Subir/borrar archivos no se expone (la subida es en dos pasos con URL firmada; sin capacidades destructivas).
- Riesgo residual: la cookie de sesión es un secreto de larga vida; un token de agente con alcance limitado (cambio de auth, SDD) queda como propuesta P-050.

## 2026-12-14 — FU-06: guardar lo que genera la IA

- Migración `20261214080000_estudio`: `study_plans`, `study_items` (con trozo, archivo, página y cita; al borrar el archivo queda `source_deleted`), `reviews` + vista `card_schedule`, `mock_exams`/`mock_questions`/`mock_attempts` con `submit_attempt()` (corrige opción múltiple; la nota no la escribe el estudiante), y `jobs` con tipos de generación, `params`, `result` y `enqueue_generation()` (valida rangos, idempotente, 409 sin material).
- `web/lib/generation/`: `runGenerationJob` (plan → flashcards, ejercicios o simulacro con el núcleo de FU-04; la cita se resuelve a su trozo; sin trozo no hay ítem), puerto Supabase con la clave de servicio filtrando por dueño, `OwnerUsageSink` (tope mensual por cuenta desde el worker). El worker despacha por tipo; sin `ANTHROPIC_API_KEY` la generación falla con `llm_not_configured` y la ingesta sigue.
- API: `POST /api/courses/{id}/{plan,flashcards,exercises,mocks}` → 202 `{job_id}` (422, 409, 429 por tope), `GET/PATCH /api/courses/{id}/plan`, `GET /api/courses/{id}/items`, `GET /api/mocks/{id}` (sin respuestas), `GET /api/jobs/{id}` con `result`.
- Decisiones: generación en el worker y no en la petición, porque tarda minutos; el plan corregido por el estudiante manda en las generaciones siguientes; la metodología siempre sale de la tabla determinista; el worker corre con `--conditions=react-server`, porque la pasarela LLM importa `server-only`.
- Verificado: tests SQL (nuevo `study.test.sql`), reversión y reaplicación, 145 tests unitarios, lint, typecheck y build.
- No verificado: generación con el modelo real, porque no hay API key en el entorno; el worker contra Supabase real con trabajos de generación.
- Revisión independiente (contexto limpio): 13 hallazgos, ninguno grave y 7 medios. Aplicados:
  - permisos explícitos al worker, con su escritura probada como `service_role`;
  - preguntas de simulacro fuera de `/items`;
  - tema solo propio y de la misma materia;
  - cursor compuesto;
  - `finish`/`fail` lanzan error y `claim_job` cierra un trabajo tras 5 caídas (lease de 30 min para la generación);
  - reintentos sin duplicados;
  - cita resuelta al trozo que la contiene;
  - reprocesar el archivo no borra citas;
  - `record_review()` calcula el repaso en la base;
  - una sola generación en curso por materia y tipo;
  - solo cuenta el material listo;
  - `chunk_id` y códigos de error en el contrato.
- Riesgos aceptados, que solo afectan a datos propios:
  - el estudiante puede leer por PostgREST la respuesta de una pregunta de simulacro;
  - puede escribir otra metodología en su plan.

## 2026-12-14 — DU-03 + DU-06: repasar flashcards y ver progreso

- API: `POST /api/study-items/{id}/reviews` (`record_review`, SM-2 en la base; 404 si no es del usuario, 422 si la nota no es entera 1-4), `GET /api/courses/{id}/reviews/due` (vista `card_schedule`, `due_at ≤ ahora`, tope 100 por carga, `total` real) y `GET /api/courses/{id}/progress`.
- Progreso (`web/lib/study/progress.ts`, función pura con tests): por tema, tarjeta dominada = próximo repaso a ≥ 21 días; dominio = promedio de las señales disponibles (tarjetas: `min(1, intervalo/21)`; simulacros: aciertos de opción múltiple corregidos, sin contar abiertas ni ejercicios que se autoevalúan). Más próximos repasos a 7 días y últimos 5 simulacros.
- UI: `/estudio/[cursoId]/flashcards` usa datos reales, guarda cada nota por la API, botón «Generar flashcards» (POST + polling de `/api/jobs/{id}`, 2 s); nueva pestaña `/estudio/[cursoId]/progreso`; `/estudio` y el layout del curso leen cursos reales (antes `mockRepository`).
- Decisiones: sin migraciones nuevas (todo cabe en FU-06); quité la vista previa del intervalo en los botones de nota porque la pantalla no conoce el estado SM-2 de cada tarjeta y mostraría un dato falso; el intervalo real se muestra tras calificar.
- Verificado: 158 tests, lint y typecheck. No verificado: contra Supabase real ni con modelo real (no hay Docker ni API key en este contenedor); la pantalla en el navegador.
- Pendiente fuera de alcance: `material`, `simulacro` y `ejercicios` bajo `/estudio/[cursoId]` siguen con `mockRepository` y ids simulados (P-019).

## 2026-12-14 — CI: recorte de minutos de GitHub Actions

- Aviso de GitHub a Diego: 90 % de los minutos de Actions usados. La causa era el ABM CI: 6 trabajos por ejecución (Linux, macOS ×10 y Windows ×2, con Python 3.9 y 3.13), y cada push a un PR corría dos veces (`push` y `pull_request`).
- Cambios:
  - ambos workflows solo en `pull_request`, más `workflow_dispatch` manual;
  - `concurrency` con `cancel-in-progress`;
  - ABM CI solo en Ubuntu con Python 3.9; macOS y Windows a mano con `multi_os=true` antes de un release;
  - Web CI solo si cambia `web/` o su workflow.
- Efecto estimado: de unos 6 trabajos con multiplicador (~26 minutos-equivalente por ejecución de ABM CI) ×2 eventos a 1 trabajo ×1 evento por push.
- Si se agotan los minutos, se valida en local: `./abm check`, `npm run lint`, `typecheck`, `test`, `build` y `web/supabase/tests/run.sh`.

## DU-04 + DU-05 — simulacros y ejercicios con datos reales (2026-12-14)

- API: `POST /api/mocks/{id}/attempts`, `PUT`/`GET /api/attempts/{id}` (corrige con `submit_attempt`; tras enviar devuelve respuestas, pasos y citas con archivo y página), `GET /api/courses/{id}/mocks` (lista para elegir el simulacro). Sin migraciones nuevas.
- UI: `/estudio/[cursoId]/simulacro` y `/ejercicios` leen la API; botones "Generar" hacen POST y siguen `GET /api/jobs/{id}` cada 2 s (máx. 10 min) con estados de error claros. Matemática con KaTeX (`$...$`, `$$...$$`, `trust` apagado).
- El layout de `/estudio/[cursoId]` ya lee la materia real (antes `mock-data`, que daba 404 con ids reales).
- Decisiones: abiertas y ejercicios no puntúan (autoevaluación, así lo define `submit_attempt`); el simulacro mostrado es el más reciente; si falla el envío se conservan las respuestas para reintentar; al agotarse el tiempo se envía solo.
- Verificado: tsc, eslint, 153 pruebas (incluye rutas de intentos y `splitMath`), `next build`. No verificado: contra Supabase real y modelo real (sin Docker ni API key); la UI no se probó en navegador.

## 2026-12-14 — DU-01 biblioteca y DU-02 plan de estudio; unión de /materias en /estudio (P-019)

- DU-01 queda completa: la biblioteca real (subida, estado, texto por página, búsqueda y borrado, de FU-03) vive ahora en la pestaña Material del curso. Se probó contra Supabase real en la laptop de Diego (PR #6).

- Pestaña **Plan** en `/estudio/[cursoId]/plan`:
  - estado vacío con botón "Generar plan con IA";
  - progreso mientras trabaja la IA (sondeo de `/api/jobs/{id}`);
  - método, técnicas, formatos y por qué;
  - aviso cuando se usó el método general;
  - corregir materia y tipo, lo que recalcula el método sin llamar al modelo.
- Hook común para generar desde la interfaz: `components/study/generation.ts` (`useGeneration`, mensajes por código de error).
- **Decisión P-019**: manda `/estudio` y no `/materias`, al revés del default. Motivo: `/estudio` ya tiene la estructura de curso con pestañas (material, plan, flashcards, simulacros, ejercicios) y `/materias` solo cubría el material.
  - El material real (subida, archivos, búsqueda) ahora vive en la pestaña Material, y el texto extraído en `/estudio/[cursoId]/archivos/[uploadId]`.
  - `/materias/*` redirige con `redirects()` de `next.config.ts`.
  - El encabezado del curso lee el curso y el plan reales.
- Al entrar, la persona llega a `/estudio` en vez de a `/cuenta`. Hay navegación "Mis cursos · Mi cuenta" y un enlace desde `/cuenta`.
- Verificado:
  - typecheck, lint, 146 tests y build;
  - Playwright contra un Supabase falso (sesión y tablas mínimas) con la API interceptada: vacío → generar → sondeo → plan → corregir, sin errores de consola, en móvil 390 px;
  - sin sesión, `/estudio`, `/materias/*` y el plan llevan a `/entrar`.
- No verificado: con Supabase real y el worker. La prueba en la laptop de Diego queda para cuando él lo pida.

## 2026-12-14 — Correcciones de la revisión de simulacros, ejercicios y progreso (M2/M3)

- Simulacro sin entregar: la cita (archivo, página, trozo) ya no se envía; delataba la respuesta.
- El tiempo límite lo controla el servidor: migración `20261214090000_simulacro_tiempo.sql` (con rollback) agrega `mock_attempts.late` y redefine `submit_attempt` (2 min de gracia; ignora preguntas bloqueadas).
- El temporizador cuenta contra una hora límite (no se atrasa si la pestaña duerme) y bloquea las respuestas al agotarse.
- Progreso: cuenta solo el primer intento a tiempo de cada simulacro.
- Menores: 404 en simulacros de una materia ajena, errores de base de datos al iniciar un intento, fecha en hora de Lima, aviso si falla el conteo de repasos, KaTeX en las tarjetas y un solo mapa de mensajes de error de generación.
- Verificado: SQL (4 archivos, con pruebas nuevas de plazo y bloqueo; rollback y reaplicación), typecheck, lint, 167 pruebas, build.
- No verificado: contra Supabase real y modelo real; la UI del simulacro no se probó en navegador.

## 2026-12-14 — Proveedor Gemini en la pasarela LLM

- Diego pidió probar la generación con Gemini de Google en su nivel gratuito, en vez de con una API key de Claude.
- `web/lib/llm/gemini.ts` usa el SDK oficial `@google/genai` 3.9.0: JSON con esquema (`responseJsonSchema`), `thinkingLevel` en modelos 3.x y posteriores, y reintentos ante 429 y 5xx. Los tokens de razonamiento cuentan para el tope mensual.
- `web/lib/llm/provider.ts` (`createLlm`) elige el proveedor según `LLM_PROVIDER` (Claude por defecto); el worker lo usa. `checkServerEnv` exige la clave del proveedor elegido.
- Claude sigue disponible sin cambios.
- Pendiente P-051: el nivel gratuito de Gemini puede usar los datos enviados, así que solo sirve para desarrollo con material propio.
- Verificado: pruebas unitarias con un cliente simulado (pedido, reintentos, errores, rechazos), typecheck, lint y build.
- No verificado: llamada real a Gemini, porque no hay clave en el entorno. La prueba se hará en la laptop de Diego.

## 2026-12-28 — Estudiora en la nube (abrir con un enlace)

- Pedido de Diego: que sea más fácil abrir la app, con los conectores que agregó. Se publica en Vercel + Supabase, planes gratis, sin dominio propio y con el registro cerrado.
- Cola sin worker aparte: `lib/jobs/` ejecuta los trabajos dentro de la app; `lib/llm/resumable.ts` reparte la generación en tramos de menos de 300 s sin repetir llamadas al modelo. El worker local sigue igual y comparte `processJob`.
- Migración `20261228220000_nube.sql`: respuestas a medias (solo clave de servicio) y lista de correos que pueden crear cuenta.
- `npm run nube` copia cuentas, material y avances desde la laptop, y pasa las claves a Vercel sin mostrarlas.
- La extracción sigue en un proceso hijo sin secretos (`dist/sandbox-child.mjs`). En la nube no hay antivirus ni corte de red: aceptable mientras solo Diego suba material propio.
- Verificado: 244 pruebas, lint, tipos, build, pruebas SQL; copia de datos entre dos bases Postgres (repetida, sin duplicar); extracción de un PDF solo con los archivos que viajan a la nube.
- 2026-12-29: `npm run nube` copia también las imágenes de las láminas (almacén `laminas`). Sin probar contra la nube.
- No verificado al fusionar: el recorrido en la nube con datos y modelo reales.

## 2026-12-28 — Tutor del curso (DU-07)

- Pestaña Tutor en cada curso: responde solo con el material subido, con archivo, página y frase comprobada. Tres modos: explicar, guiar con pistas y explicación propia con huecos señalados (Feynman). Diseño: `design_docs/tutor.md`.
- Se abre también desde una flashcard, un ejercicio o una pregunta de simulacro corregida.
- Una sola llamada al modelo por mensaje; la búsqueda es de Postgres y la flashcard propuesta viene en la misma respuesta.
- El worker responde al tutor en un bucle aparte, para que no espere detrás de una generación.
- Con `JOBS_RUNNER=inline` (la app en la nube, sin worker) responde la propia app tras contestar la petición (`web/lib/tutor/inline.ts`).
- Revisión independiente: 11 hallazgos, ninguno bloqueante; corregidos los que afectaban a la búsqueda al cambiar de tema, los campos sin cita, los reintentos y los estados de la pantalla. Aceptado: abrir el tutor desde una pregunta de un simulacro sin entregar mostraría la respuesta, solo a uno mismo.
- Migración `20261228224500_tutor.sql` con rollback y tests SQL.
- Verificado: tests SQL, unitarios, tipos, lint, build y recorrido en navegador móvil (390 px) con Postgres, PostgREST y worker reales, sesión simulada y un servidor que imita a Gemini.
- No verificado: calidad, tiempo y esquema con el Gemini real (la clave está solo en la laptop de Diego) y Supabase completo.

## 2026-12-28 — Seguridad, errores y rendimiento

- Permisos: Supabase concede EXECUTE a `anon` y `authenticated` por defecto, así que `revoke ... from public` no cerraba las funciones internas. Con la clave pública y sin sesión se podía llamar a `claim_job()` y quedarse con trabajos ajenos (ids y estado, nunca contenido). Lo corrige `20261228211500_seguridad.sql`; `supabase/tests/shim.sql` imita ahora esos permisos y `seguridad.test.sql` falla si una función o tabla nueva queda abierta.
- Sesión: cookies HttpOnly, y Secure con https (REQ-004; `@supabase/ssr` las crea legibles desde JavaScript). Política de contenido y cabeceras de seguridad. Cerrada una redirección abierta en `/auth/confirm` con tabuladores en `next`.
- Subidas: extensión comprobada antes de subir (415), 50 archivos en proceso y 200 materias por cuenta, cuerpos JSON de hasta 1 MB, reintento si se corta la conexión al terminar.
- Archivos colgados: un trabajo de ingesta abandonado cierra su archivo; volver a subir uno que falló ya no choca con el índice de duplicados; un reintento tras promover encuentra el archivo; la limpieza borra objetos sin fila.
- IA: se descarta el texto que la persona no ve (fuera de página, microscópico, oculto en Word, caracteres invisibles) y se refuerza el filtro de etiquetas.
- Rendimiento: índices en claves foráneas. Borrar una materia con 240 000 repasos en la base pasó de 1180 ms a 7 ms. El progreso lee todas las tarjetas (antes, 1000 como máximo).
- Páginas de error y 404 con la marca.
- Verificado: con Supabase local real y dos cuentas en navegador, entrada, subida e ingesta por la interfaz, 15 peticiones de la otra cuenta (todas 404) y funciones internas sin sesión (401). Tests SQL, rollback y reaplicación, pruebas, lint, tipos y build.
- No verificado: generación con modelo real. Riesgo residual: texto blanco sobre fondo blanco en un PDF sigue llegando a la IA, tratado solo como dato.

## 2026-12-28 — Interfaz más cómoda y móvil

- Inicio con "Qué toca hoy" (un botón), meta diaria, racha y primeros pasos.
- Repaso: gestos en pantallas táctiles, atajos visibles y modo concentración con temporizador.
- App instalable (manifiesto e iconos), tema claro/oscuro elegible en Mi cuenta, enlace para saltar al contenido. Sin migraciones ni modo sin conexión.
- Verificado: lint, typecheck, 215 pruebas, build; pantallas revisadas en navegador con datos de ejemplo. No verificado: con sesión y Supabase reales, ni instalación en un teléfono físico.

## 2026-12-28 — Rediseño visual completo

- Sistema visual nuevo (tokens, tipografías en el repo, clases compartidas en `web/components/styles.ts`) aplicado a todas las pantallas, incluidas portada, entrada y errores. Detalle en `design_docs/style_guide.md`.
- Portada del día con la aurora de la semana, cursos como cuadernos, flashcards como fichas, citas con resaltador, gráfico de próximos repasos y zona para arrastrar archivos.
- Celular: barra fija abajo dentro del curso. Iconos de la app instalable rehechos.
- Verificado: lint, tipos, pruebas y build; pantallas a 1280 y 390 px, claro y oscuro, con un Supabase simulado. No verificado: Supabase real ni teléfono físico.

## 2026-12-28 — Generación con IA más rápida y retomable

- Flashcards: hasta 20 tarjetas por llamada con ventanas grandes de material; cada tarjeta se guarda y se ve en cuanto la IA la escribe, y se puede repasar sin esperar al final. No se repite lo ya creado.
- Cuota agotada: se prueba otro modelo (`LLM_FALLBACK_MODEL`, por defecto `gemini-3.5-flash-lite`) y, si tampoco queda, el trabajo se pausa con la hora de reanudación y sigue solo donde quedó (7 días como máximo). Botones para reintentar ya o cancelar. Vale para plan, flashcards, ejercicios y simulacros.
- Calidad: guía de formatos y reglas por materia, filtro de tarjetas pobres y reparación de LaTeX. Dominio nuevo: economía y negocios. El plan muestra temas, enfoque y rutina de estudio.
- Worker: un carril reservado para archivos, latido cada minuto (una generación caída se retoma en 5 min, antes 30) y un error ya no lo tumba. Migración `20261228221000_generacion_reanudable.sql`, con rollback.
- Verificado: lint, tipos, 318 pruebas, 6 archivos SQL con rollback y reaplicación, build, y en navegador con base real (Postgres y PostgREST) y un Gemini simulado: generar, pausa, recarga, reanudar, cancelar, plan y 390 px, sin errores de consola. Primeras tarjetas a los 4,9 s con ese simulador.
- No verificado: velocidad, calidad y cuotas con el modelo real (no hay clave en este entorno), ni el Supabase de la laptop.

## 2026-12-28 — Simulacros y ejercicios v2

- Plan: `planning/practica-v2.md`. Migración `20261228223000_practica.sql` (con reversión).
- Generación: imita del examen pasado la cantidad, los tipos, el peso por tema, la dificultad y el ritmo; casos clínicos en medicina; nota por cada opción; hasta 12 preguntas por llamada (un simulacro de 20 usa 2 o 3 llamadas; antes hasta 13).
- Práctica sin IA: cuaderno de errores (sale con dos aciertos separados dos días), temas flojos y simulacros armados con preguntas que ya existen.
- Simulacro: mapa de preguntas, marcar para revisar, retomar tras recargar, resultado por tema, autoevaluación y enlace a la página de la fuente.
- Corregido: el filtro tomaba `$1$` y `$-1$` como opciones repetidas y descartaba preguntas válidas; el tiempo del simulacro baja si salen menos preguntas.
- Verificado: lint, tipos, pruebas, build, tests SQL, reversión y reaplicación; recorrido en navegador (390 px) contra Postgres y PostgREST reales con autenticación simulada: generar, fallar, cuaderno, simulacro de errores, recargar, retomar, enviar y resultados.
- No verificado: calidad de las preguntas y lectura del examen con el modelo real (se usó uno simulado; no hay clave en el entorno), ni en un teléfono físico.

## 2026-12-28 — Interfaz, segunda ronda: celular y pantallas nuevas

- Celular: cabecera del curso en una línea, Tutor en la barra y botones de calificar siempre a la vista.
- Simulacro en curso sin menús, con aviso de color al acabarse el tiempo y salida que conserva las respuestas. Corrección con mapa de preguntas y qué repasar primero.
- Tutor: cuadro para escribir fijo abajo; las respuestas se leen desde el comienzo. Opciones de generación plegadas. Cierre del repaso con la aurora de lo recordado.
- `darkreader-lock`: la extensión Dark Reader recoloreaba la app y causaba un aviso de hidratación; la app ya tiene tema oscuro en Mi cuenta.
- Verificado: lint, tipos, 374 pruebas, build; recorrido en navegador (390 y 1280 px, claro y oscuro) con un Supabase simulado: repasar, concentrarse, marcar, salir, retomar y enviar un simulacro, y preguntar al tutor. No verificado: Supabase real, teléfono físico ni Dark Reader instalado.

## 2026-12-29 — Técnicas de estudio por materia

- Sección «Técnicas» en cada curso con ocho técnicas ordenadas según la materia (`planning/tecnicas.md`). Siete reutilizan tarjetas y ejercicios sin gastar IA; la ficha del tema usa una consulta y queda guardada.
- Migración `20261229010000_tecnicas.sql` (aditiva): `technique_sessions`, `topic_sheets` y sus funciones.
- Revisión independiente: 11 hallazgos, ninguno crítico, todos corregidos (cifras partidas en los huecos, fechas sin respaldo en la línea de tiempo, rondas repetidas, rehacer la ficha durante la prueba, cambio de tema accidental, atajos globales, entre otros).
- Verificado: lint, tipos, pruebas, build, tests SQL, reversión y reaplicación; las ocho técnicas recorridas en navegador (390 y 1280 px, claro y oscuro) contra Postgres y PostgREST reales con autenticación e IA simuladas.
- No verificado: ficha con el modelo real, voces y uso en un teléfono físico, lector de pantalla.

## 2026-12-29 — La app aprende de cada estudiante (DU-09)

- Diseño: `design_docs/aprendizaje.md`. Migración `20261229020000_aprendizaje.sql`, con reversión.
- Página «Cómo aprendes»: memoria, motivos de los fallos, seguridad, dificultad, mejor hora y duración, por materia y tema. Se corrige, se apaga por partes o se borra. Si faltan datos, dice cuántos.
- Cambia de verdad: fecha de cada repaso (con el motivo en pantalla), orden y tamaño de la sesión, «qué toca hoy», «Tu semana» en el plan, dificultad, técnica recomendada y pista para tutor y generación. Sin gastar IA.
- Verificado: lint, tipos, pruebas, build, tests SQL con reversión y reaplicación; revisión independiente con diez hallazgos corregidos; recorrido en navegador con Supabase local completo (repasar, responder, corregir, apagar, borrar; 390 y 1200 px, claro y oscuro).
- No verificado: Gemini real con la pista, teléfono físico, ni semanas de uso real.

## 2026-12-29 — DU-10 lector del material

- Producido: lector con subrayados, notas, flashcard desde un subrayado, paso al tutor, página original del PDF, sección Subrayados y citas que abren en su frase. Diseño: `design_docs/lector.md`. Migración `20261229120000_lector.sql` con reversión.
- Verificado: tests unitarios y SQL, reversión y reaplicación, lint, tipos y build; recorrido en Chromium contra Supabase local (computadora y celular simulado, claro y oscuro).
- Revisión independiente: 8 hallazgos (2 mayores: nota perdida al cambiar de página y enlaces que reabrían otra página). Corregidos; comprobados en navegador los de nota, enlaces, selección, tutor, PDF y teclado.
- No verificado: Safari, teléfono físico, lector de pantalla, trozos de PDF contra Supabase en la nube.

## 2026-12-29 — Interfaz, tercera ronda

- Curso sin material: cada sección explica qué hace, con una muestra, y lleva a subir material; mientras se procesa, la página se actualiza sola. Antes ofrecían «Generar» y fallaba.
- Técnicas: sesión sin menús con salida y avance, botón para seguir a la vista en el celular y cierre con aurora. Lo que falta para usarlas se agrupa por requisito.
- Material: primero los archivos y la subida plegada cuando ya hay alguno. «Cómo aprendes» separa lo que ya sabe de lo que falta. Menú del curso en tres grupos y títulos iguales en todas las secciones.
- Verificado: lint, tipos, pruebas y build; recorrido en navegador (390 y 1280 px, claro y oscuro) con datos simulados: curso vacío, con material en proceso, con material y en uso; siete técnicas (audio solo hasta el reproductor).
- No verificado: ficha del tema en curso, voces, Supabase real, teléfono físico ni lector de pantalla.

## 2026-12-29 — Tapar partes de imágenes y mapas conceptuales

- Plan y decisiones: `planning/tecnicas.md`. Migración `20261229110000_laminas_mapas.sql`, con reversión. Sin llamadas a la IA.
- Láminas: desde una foto, una imagen o una página de PDF; recorte, rótulos del PDF encontrados solos, editor con dedo, ratón y teclado, guardado automático y práctica con corrección.
- Mapas: relaciones escritas que se dibujan solas, sugerencias desde tarjetas y ficha, arrastrar, y reconstruir con conceptos borrados.
- Verificado: lint, tipos, pruebas, build y tests SQL con reversión y reaplicación; recorrido en navegador con Supabase local completo (390 y 1280 px, claro y oscuro, dedo simulado, sin red, otra cuenta, borrado del PDF de origen); revisión independiente con once hallazgos corregidos (guardado al salir, respuestas tardías, topes, deshacer, teclado y lector de pantalla).
- No verificado: teléfono físico, lector de pantalla real, fotos HEIC ni PDF escaneados reales. La migración no está aplicada en línea ni en la laptop.

## 2026-12-29 — Recorrido completo con Supabase local

- Se recorrió la app entera (cuenta, material, plan, tarjetas, ejercicios, siete técnicas, simulacros, tutor, progreso, perfil, borrar) con Supabase completo en local, el worker y un Gemini simulado.
- Simulacro: el reloj volvía a empezar al salir y regresar con atrás/adelante (la página oculta repite sus efectos); ahora hay una hora límite fija. Si el tiempo vence con la página cerrada, se puede entregar lo respondido.
- Progreso y «Cómo aprendes» señalaban temas flojos distintos; ahora usan la misma medida. Las tarjetas falladas ya no cuentan como nuevas ni pierden prioridad en el repaso.
- Tutor: sus tarjetas heredan tema (migración `20261229120500_tarjeta_tutor_tema.sql`, con reversión); Enter envía con teclado físico.
- Entrar, registro y recuperar conservan lo escrito tras un error (salvo la contraseña). Generación en pausa por cuota: ya no da falso aviso de demora y cancelar responde enseguida. Menos consultas repetidas por página.
- Verificado: lint, tipos, pruebas, build, tests SQL con reversión y reaplicación; axe en 18 pantallas (claro en escritorio, oscuro en celular) sin fallos; una segunda cuenta no ve nada de la primera.
- No verificado: Gemini real, teléfono físico, lector de pantalla, voces, y las técnicas «caso por etapas» y «ejemplos que se borran» con datos (el Gemini simulado no genera ese material).

## 2026-12-29 · Interfaz, cuarta ronda: menú, lector, tarjetas, láminas y mapas

- Menú del curso de 10 a 8 entradas: Subrayados vive en Material, «Cómo aprendes» en Progreso y «Mis tarjetas» junto a Repaso. Las direcciones no cambian.
- Lector en el celular: el texto empieza a 190 px y no a 447; barra propia para pasar página; párrafos sin doble espacio; los tres tipos de subrayado caben en una fila.
- Mis tarjetas: la primera aparece a 415 px y no a 730; tocar una la abre para editarla, ocultarla o borrarla; filtros plegados y «Seleccionar varias» con acciones fijas abajo. Importar: zona para elegir o arrastrar el mazo.
- Láminas y mapas: el editor muestra su nombre; el mapa va antes que el formulario y se abre centrado.
- Verificado con Supabase local y datos de ejemplo, a 390 y 1280 px, claro y oscuro (muestra): recorrido de lector, tarjetas y mapa sin errores de consola. Sin migraciones.
- No verificado: teléfono físico, lector de pantalla, selección de texto con el dedo.

## 2026-12-29 · Segunda prueba completa: encaje de lector, tarjetas, láminas y mapas

- Las flashcards creadas desde un subrayado quedaban «Sin tema» y no contaban por tema; ahora lo heredan con la misma regla que las del tutor (migración `20261229140000_tema_subrayado.sql`, con reversión; corrige también las ya guardadas).
- Mazos grandes: importar 1557 tarjetas pedía «Repasa 1557» hoy. Las nunca vistas entran ahora al ritmo de la meta diaria, después de los repasos (`web/lib/study/pace.ts`); portada, repaso, progreso y semana dan el mismo número, y quien quiera puede adelantar. En la API de progreso, `totals.due` es lo de hoy y `totals.waiting` las nuevas que esperan.
- Cursos con solo tarjetas propias o importadas: plan, ejercicios, simulacros y repaso ofrecían generar con IA sin material. Ahora piden subirlo, y repaso, técnicas, progreso y la semana siguen funcionando.
- Verificado: «Caso por etapas» y «Ejemplos que se borran» con datos (insertados, no generados por Gemini), de principio a fin; láminas y mapas; borrado de un archivo con subrayados, tarjetas y lámina; una segunda cuenta no ve ni cambia nada (16 llamadas a la API y 6 pantallas); axe en 13 pantallas; lint, tipos, pruebas, build y SQL con reversión.
- Aviso menor sin corregir: en el celular, el lector oculta el encabezado con el título de nivel 1.
- No verificado: Gemini real, teléfono físico, lector de pantalla y voces.

## 2026-12-29 · Velocidad y repaso sin conexión (DU-11)

- Producido: migraciones `20261229150000_velocidad.sql` y `20261229160000_sin_conexion.sql` (+ reversión y tests), `web/lib/offline/`, `web/components/offline/`, `web/public/sw.js`, `/sin-conexion`, `/api/offline`, `/api/reviews/sync`. Diseño y mediciones en `design_docs/rendimiento_offline.md`.
- Verificado: lint, tipos, 578 tests, build, tests SQL y reversión; recorrido con navegador y Supabase local (corte a mitad, contestación perdida, dos pestañas, servidor caído, sesión caducada, cambio de cuenta, cierre de sesión): un repaso por respuesta.
- Revisión independiente: 11 hallazgos; 10 corregidos y uno documentado como límite (respuestas de la misma tarjeta en dos dispositivos).
- Riesgos residuales: sin probar en teléfono físico, Safari ni la app publicada. Las dos migraciones deben aplicarse antes de usar este código.

## 2026-12-29 · Segunda revisión de seguridad y errores

- Alcance: todo lo fusionado desde el PR 21 (importación, láminas, mapas, lector, tutor, sin conexión, trabajos en Vercel, funciones y permisos SQL). Sin migraciones nuevas.
- Aislamiento: con una segunda cuenta en el navegador, 50 llamadas a la API contra recursos ajenos (también propios que apuntan a ajenos) y 7 pantallas; ninguna mostró ni cambió nada.
- Corregido, material de matemáticas: si un corte de trozo caía en medio de una letra como 𝑥 (dos unidades UTF-16), la base rechazaba el lote y el archivo se quedaba en «procesando». Reproducido con un archivo real y comprobado después (`web/lib/ingest/chunk.ts`).
- Corregido, texto pegado: un nulo (común al copiar de un PDF) o un emoji cortado daba error 500 en cursos, notas, tarjetas, mapas, láminas y tutor. `parseCleanJson` lo limpia en la entrada de la API y en la salida del modelo.
- Corregido, valores fuera de rango: la base los rechazaba y salía 500; ahora 422. Sesión caducada a mitad de una función: 401; trabajo en curso: 409.
- KaTeX 0.16 → 0.19.1 por el aviso GHSA-238p-pmpm-9mq7 (severidad baja). `npm audit --omit=dev`: 0. Fórmulas revisadas en el navegador.
- Verificado: 588 tests, lint, tipos, build y el mismo recorrido de ataque repetido sin ningún 500.
- No verificado: Gemini real, Safari, la app publicada. La suite SQL no se repitió en local (no cambió SQL); corre en el CI.
- Riesgo residual: repasos, respuestas y mensajes del tutor no tienen tope de filas por cuenta (cola de pendientes; importa al abrir el registro).

## 2026-12-29 · Camino al examen (DU-12)

- Producido: migración `20261229170000_examen.sql` (+ reversión y tests), `web/lib/study/exam/`, la parte de arriba de «Plan» y el siguiente paso de la portada. Diseño en `design_docs/camino_examen.md`. Sin llamadas a la IA y sin entradas nuevas en el menú.
- Revisión independiente: 8 hallazgos. El grave: el camino volvía cada día a los primeros temas y otros no se veían nunca; ahora va por vueltas y un test vive el camino entero día a día. Corregidos también el inicio heredado tras cerrar un examen, el camino apagado sin aviso, la portada con varios cursos y el tramo de siete días. Aceptado: una fecha cambiada después de pasada cuenta como examen nuevo.
- Verificado: lint, tipos, tests, build, tests SQL con reversión y reaplicación; recorrido con navegador y Supabase local a 390 y 1280 px, también con el ajuste apagado, con dos cursos y con la base sin la migración. axe señaló un contraste, corregido; tras corregirlo se repitió en la vista principal del plan, sin fallos.
- No verificado: uso real durante semanas, teléfono físico, lector de pantalla. La migración no está aplicada en línea ni en la laptop; sin ella la app sigue como antes, sin el camino.

## 2026-12-29 · Tercera prueba completa y pruebas de recorrido automáticas

- Alcance: cómo encajan velocidad, sin conexión, seguridad y camino al examen con el resto. Sin migraciones nuevas.
- Corregido: «Progreso» sugería algo distinto del camino; sin conexión se ignoraba la meta diaria; el primer simulacro del camino obligaba a usar la IA aunque ya hubiera preguntas; el repaso no avisaba que la meta del día estaba cumplida; error interno al preparar «Simulacros» (hora actual leída antes de la conexión).
- Producido: `npm run e2e` (`web/e2e/`), 15 recorridos con navegador, base local y Gemini falso. No corre en CI. Uso en `web/README.md`.
- Verificado: lint, tipos, 638 tests, build y los 15 recorridos (1,1 min), también con los topes de datos del PR 41. La orden se niega a correr con una base remota, con un worker abierto o con trabajos en cola, y no deja cuentas de prueba.
- No verificado: `npm run e2e` en Windows, Gemini real, teléfono físico, Safari, lector de pantalla.

## 2026-12-29 · Antivirus en la nube y topes de datos por cuenta

- Antivirus: ClamAV en una máquina aislada del plan gratuito, con la red limitada al servidor de firmas (`web/lib/ingest/scan-cloud.ts`). Se activa con `ANTIVIRUS=vercel-sandbox`, que guarda `npm run nube`; sin ella nada cambia. Opciones descartadas y mediciones en `design_docs/antivirus.md`. No se contrató nada.
- Topes: migración `20261229180000_topes.sql` (+ reversión y tests): texto extraído por archivo y por cuenta, filas por día y de por vida. Encontrado de paso y cerrado: el método del plan y las respuestas de un simulacro no tenían tamaño máximo, y `login_failed` admitía textos de cualquier largo sin sesión.
- Verificado: los guiones reales en máquinas de prueba (virus suelto y dentro de un DOCX, 50 MB, dos a la vez, reanudar, fallos); 636 tests, lint, tipos, build, SQL con reversión y reaplicación; recorrido con dos cuentas sin ningún 500; app compilada contra un proveedor simulado: sin antivirus disponible el archivo espera y no se procesa.
- No verificado: la app publicada con la variable activa.
- Riesgos residuales: el cupo gratuito da para unos 1800 archivos al mes; el espacio gratuito de la base y de los archivos es de todo el proyecto (P-055); la extracción no tiene aislamiento de red propio (P-053).
- La migración debe aplicarse antes de usar este código: sin ella, los archivos nuevos no terminan de procesarse.

## 2026-12-29 — MAT-2912 matemática y materias con cálculo

- Producido: corrector de resultados equivalentes y revisor de desarrollos sin IA (`web/lib/math/`), campo con símbolos y vista previa, encaje en ejercicios, técnicas y simulacros, e indicación al modelo para que `back` traiga solo el resultado. Plan y decisiones en `planning/matematica.md`. Sin migración.
- Revisión independiente: 7 hallazgos corregidos (el grave: una orden de LaTeX con nombre de propiedad de JavaScript rompía la pantalla).
- Verificado: tests, lint, tipos y build; dos recorridos nuevos en `web/e2e/matematica.spec.ts` (celular y simulacro) con Supabase local.
- No verificado: Gemini real siguiendo la indicación nueva sobre `back`, teléfono físico, lector de pantalla.
- Riesgos residuales: si el modelo se equivoca en la respuesta, el corrector marcará como distinto un resultado correcto; por eso la nota se puede cambiar.

## 2026-12-29 · Empezar un curso nuevo más fácil

- Cambios: en una cuenta vacía va primero el formulario, con fecha de examen opcional; el inicio dice «Estamos leyendo tu material» (o que el archivo falló) en vez de pedir que subas material otra vez; al subir se cierra el formulario y se ve el archivo, con aviso si tarda más de 10 minutos; con la IA apagada la generación lo dice al momento y, si no sale, ofrece escribir o importar tarjetas; «Borrar materia» queda como un enlace. Sin migraciones.
- Verificado: lint, tipos, 640 tests, build, los 15 recorridos y `./abm check`; capturas a 390 y 1280 px con base local y Gemini falso.
- No verificado: teléfono físico, lector de pantalla, Gemini real, cuota agotada vista en pantalla.

## 2026-12-29 · Subir apuntes en cualquier formato (OCR-2912)

- Antes: las fotos y los escaneos nunca se leían; en Word y PowerPoint se perdían ecuaciones, orden de diapositivas y notas; un TXT que no fuera UTF-8 se rechazaba; solo se podía subir un archivo a la vez.
- Producido: lector local de imágenes y lectura con IA a pedido (`web/lib/ocr/`), varias fotos en un solo documento, HEIC, texto pegado, varios archivos a la vez y mensajes que dicen qué hacer. Migración `20261229190000_lectura_de_imagenes.sql` (+ reversión y tests). Diseño en `design_docs/ingesta.md`.
- Dependencias nuevas: `tesseract.js`, `@tesseract.js-data/spa`, `libheif-js` (LGPL, servida sin modificar); `@napi-rs/canvas` pasa a directa.
- Verificado: lint, tipos, tests, build, tests SQL con reversión y reaplicación, recorridos de `npm run e2e` (3 nuevos), axe a 390 y 1280 px, y el lector con solo los archivos que se publicarían en la nube (así se encontró que faltaba uno).
- Corregido de paso: el recorrido del mazo enorme fallaba a veces por no esperar a que se guardara la última respuesta.
- No verificado: Gemini real con letra a mano, teléfono físico, Safari, la app publicada.
- La migración debe aplicarse antes de usar este código: sin ella no se termina de procesar material nuevo ni se ve bien el estado de los cursos.

## 2026-12-29 · Cuarta prueba completa: una base antigua recibe todo de golpe

- Alcance: encaje de los PR 43, 44 y 45, y una base con datos creada con el código del 14 de diciembre, usada con el del PR 29 y actualizada de una vez con las 10 migraciones siguientes.
- Resultado: se aplican todas y se conservan las filas; las pantallas, los repasos, un simulacro a medias, el tutor y el cierre del examen funcionan sobre esos datos.
- Corregido, migración `20261229200000_escaneos_con_sello.sql`: las páginas escaneadas que traían un sello («CamScanner») o un número se daban por leídas y nunca se leían. Además, un archivo con todas sus páginas por leer ya no cuenta como material listo por traer un sello.
- Corregido, `npm run nube`: con la base local sin actualizar habría copiado el material sin su cuenta de texto (la app lo vería vacío); ahora se detiene antes. Los escaneos por leer sin IA se copian con su trabajo pendiente.
- Corregido, corrector de resultados: «pH 7.4» se marcaba mal si la respuesta era «pH = 7.4», y «70 × 72 = 5040 mL/min» se tomaba por una ecuación.
- Verificado: lint, tipos, tests, build, tests SQL con ida y vuelta de la migración y los 20 recorridos de `npm run e2e`.
- No verificado: la laptop y la nube reales (`npm run nube` solo se probó hasta el punto en que se detiene), Gemini real, teléfono físico.

## 2026-12-29 · Uso en iPhone y Safari (MOV-2912)

- Alcance: los recorridos en tamaño de iPhone (WebKit) y Android (Chromium), más letra grande, teclado y gestos.
- Corregido: en WebKit, «Leer y subrayar» podía no hacer nada si se tocaba mientras la pantalla de Material se actualizaba (era un enlace de página completa; ahora es navegación interna). Con la letra al doble, «Mi cuenta» quedaba fuera de la pantalla y los rótulos de la barra de abajo se pisaban. El iPad no recibía la indicación para instalar. Bordes seguros para un iPhone acostado.
- Producido: `E2E_MOVIL=1 npm run e2e` (ver `web/README.md`) y un recorrido nuevo de letra grande. Sin migraciones.
- Verificado: lint, tipos, 863 tests, 21 recorridos de computadora y los de teléfono; en WebKit, repaso sin conexión apagando el servidor; en Android, deslizar tarjetas y tocar frases con eventos táctiles.
- No verificado: iPhone o Android reales, VoiceOver/TalkBack, seleccionar texto manteniendo el dedo, instalar en la pantalla de inicio, cámara, muesca en horizontal.
- Riesgos residuales: el recorrido de fotos en iPhone falló una vez (ver abajo).
- Después: se reprodujo 1 vez en 30. Era de la prueba: el clic llegaba mientras la página aún se desplazaba con suavidad y no se enviaba nada. Las pruebas piden ahora movimiento reducido; 150 repeticiones limpias, 50 de ellas con la máquina cargada.

## 2026-12-30 · Respaldos automáticos (RES-3012)

- Producido: respaldo diario de la base y los archivos en un almacén privado de Vercel, cifrado (`web/lib/respaldo/`, `/api/respaldos/run`), `npm run respaldo` para activar, comprobar, bajar y restaurar, y el último respaldo en «Mi cuenta». Migración `20261230100000_respaldos.sql` (+ reversión y tests). Diseño en `design_docs/respaldos.md`.
- Dependencia nueva: `@vercel/blob`.
- Verificado con Supabase local: datos de 12 recorridos (585 filas, 4 archivos), respaldo, base borrada entera y restauración. Las 24 tablas, las cuentas y los archivos quedaron idénticos por huella, y se entra con la contraseña de antes. También: reponer solo una materia borrada, repetir sin cambios y rechazar otra clave.
- Corregido por ese ensayo: la API de Supabase rechazaba la copia (borrado sin condición) y el registro de auditoría se reponía incompleto sin avisar.
- No verificado: el almacén real de Vercel y Supabase en línea; se comprueba al activarlo.
- Riesgo residual: si Vercel y la laptop se pierden a la vez, se pierden los respaldos y la clave. Supabase seguiría intacto.
