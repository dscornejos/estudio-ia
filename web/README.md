---
type: Guide
title: App web — Estudio IA
description: Cómo arrancar, probar y construir la app web de Estudio IA en local.
tags: [web, guía]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:05:00Z }
---

# App web — Estudio IA

Next.js 16 (App Router, TypeScript, Tailwind 4) + Supabase. Diseño en `../design_docs/`.

## Arrancar en local

1. `npm install`
2. Copia las variables de la sección "App web" de `../.env.example` a `.env.local` y complétalas.
3. Base local opcional (requiere Docker): `npm run db -- start`.
4. `npm run dev` y abre <http://localhost:3000>. `GET /api/health` dice qué configuración falta.

## Verificar

`npm run lint` · `npm run typecheck` · `npm test` · `npm run build` (lo mismo que corre CI).

## Base de datos

- Migraciones en `supabase/migrations/`; reversión de cada una en `supabase/rollbacks/`.
- Tests SQL (aislamiento por fila, auditoría, alta con edad mínima): `DATABASE_URL=postgres://… supabase/tests/run.sh` sobre una base vacía. Usan una imitación mínima de Supabase (`supabase/tests/shim.sql`); CI los corre en Postgres 16.

## Cuentas (FU-02)

Registro con correo verificado, edad mínima 16 y consentimientos versionados; entrar con límite de intentos; recuperar y cambiar contraseña (cierra las demás sesiones); página "Mi cuenta". Spec: `../docs/spec/cuentas-archivos/`.
