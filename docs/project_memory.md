---
type: State
title: Memoria del proyecto — Estudio IA
description: Estado actual de la app de estudio y punto de reanudación entre sesiones.
tags: [proyecto, memoria]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:55:00Z }
---

# Project memory

## Current state

- **Phase**: ejecución M1 (FU-01 y FU-02 hechos); M1-M3 en paralelo en tres hilos (ver `implementation/task_tracker.md`)
- **active_profile**: software-app (nivel de contrato extendido)
- **Ceremony**: mvp · **Mode**: turbo
- **Metodología**: proyecto SDD por datos personales; módulos IDD salvo cuentas (SDD + revisión humana). Ver `methodology-map.md`.
- **Stack**: opción A confirmada por Diego 2026-12-14 (Next.js 16 + Supabase + Claude vía pasarela). App en `web/`.
- **Plan approved**: NO (en cola)

## Last completed unit

- FU-01 scaffolding + CI (fusionado). FU-02 cuentas fusionado (PR #2).
- DU-09, la app aprende de cada estudiante (2026-12-29): `design_docs/aprendizaje.md`.
- Recorrido completo con Supabase local (2026-12-29): errores de encaje corregidos; ver `docs/work_log.md`. Falta Gemini real y teléfono físico.
- DU-11, velocidad y repaso sin conexión (2026-12-29): `design_docs/rendimiento_offline.md`. Falta teléfono físico y Safari.
- Pruebas de recorrido en local (2026-12-29): `npm run e2e` en `web/`; ver `web/README.md`. Correrlas tras cada cambio de pantallas.
- DU-12, camino al examen (2026-12-29): `design_docs/camino_examen.md`. Falta uso real durante semanas y teléfono físico.
- OCR-2912, fotos y escaneos (2026-12-29): `design_docs/ingesta.md`. Falta letra a mano con Gemini real y teléfono físico.
- Simulacros y ejercicios v2 (2026-12-28): ver `docs/work_log.md`. Falta probar la calidad con el modelo real.

## Next unit

- Probar FU-02 contra un Supabase real con `docs/guia-probar-supabase.md`; integrar los PRs de los hilos paralelos en el orden del tracker.

## Blockers

- (ninguno)
