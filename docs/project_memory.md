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

- **Phase**: ejecución M1 (FU-01 hecho; FU-02 en revisión de Diego)
- **active_profile**: software-app (nivel de contrato extendido)
- **Ceremony**: mvp · **Mode**: turbo
- **Metodología**: proyecto SDD por datos personales; módulos IDD salvo cuentas (SDD + revisión humana). Ver `methodology-map.md`.
- **Stack**: opción A confirmada por Diego 2026-12-14 (Next.js 16 + Supabase + Claude vía pasarela). App en `web/`.
- **Plan approved**: NO (en cola)

## Last completed unit

- FU-01 scaffolding + CI (fusionado). FU-02 cuentas en rama feat/fu-02-cuentas, PR pendiente de revisión humana (SDD).

## Next unit

- Tras aprobar FU-02: probarlo contra un Supabase real (local con Docker o proyecto de desarrollo); luego FU-03 datos e ingesta.

## Blockers

- (ninguno)
