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

## 2026-12-14 — FU-05 superficie agéntica

- `ops/mcp_server.py`: cliente MCP/CLI (stdlib) sobre la API HTTP: `status`, `list_courses`, `list_uploads`, `search_material` (lectura) y `create_course` (escritura, dry_run por defecto). Autenticación con la cookie de sesión de la propia persona (`ESTUDIO_SESSION_COOKIE`, solo entorno); mismo alcance que ella por RLS.
- `ads.yaml` completado (capacidades, auth, portabilidad), skill `operate-estudio-ia`, `docs/exit-plan.md`; `abm sync` regeneró los adaptadores.
- Verificado: `./abm ads-check` 0 errores; `./abm agent-conformance` 12 pasos, 0 fallan; CLI contra un servidor HTTP simulado (200, 401, falta de cookie, UUID inválido).
- No verificado: contra la app real con Supabase (sin Docker en este entorno).
- Decisión: sin migraciones ni cambios de auth en la app. Subir/borrar archivos no se expone (la subida es en dos pasos con URL firmada; sin capacidades destructivas).
- Riesgo residual: la cookie de sesión es un secreto de larga vida; un token de agente con alcance limitado (cambio de auth, SDD) queda como propuesta P-020.
