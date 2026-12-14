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
