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
- Hallazgos: la CLI de Supabase intenta enviar telemetría a un host externo (bloqueado aquí); `scripts/tests` tiene 1 fallo heredado de la plantilla ABM (`ProfileFilter.test_research_report`), también presente antes de este cambio.
- Riesgos residuales: Supabase local no se probó (requiere descargar imágenes de Docker); auth y migraciones van en FU-02/FU-03.
