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

## En la nube

La app privada de Diego corre en <https://estudiora-kappa.vercel.app> (Vercel Hobby + Supabase gratis, registro cerrado). Cada cambio en `main` se publica solo; las ramas no.

- Primera vez, o para volver a copiar lo local: `npm run nube` en la laptop (Docker Desktop abierto y base local en marcha). Aplica migraciones, copia cuentas, material y avances, y guarda las claves en Vercel sin mostrarlas. Lo que ya está en la nube no se toca. Si a la base local le faltan migraciones se detiene antes de cambiar nada: `npm run db -- migration up` y otra vez.
- **Migraciones nuevas:** no se aplican al publicar. Tras fusionar una, `npm run db -- db push --remote=ubfdtgijykjqeldgpqfq` (o `npm run nube`).
- Sin worker aparte (`JOBS_RUNNER=inline`): los trabajos corren dentro de la app después de responder. Una función dura como mucho 300 s, así que la generación va por tramos y guarda cada respuesta del modelo hasta terminar (`lib/jobs/`, `lib/llm/resumable.ts`). Una tarea diaria limpia y retoma lo pendiente.
- `SIGNUPS=closed` oculta el registro; la base además rechaza cualquier correo fuera de `signup_allowlist`.
- El nivel gratuito de Gemini puede usar lo enviado: solo material propio (P-051).

### Respaldos

La app publicada guarda cada día, cifrados y fuera de Supabase, la base entera y los archivos subidos (`../design_docs/respaldos.md`). «Mi cuenta» dice cuándo fue el último. Desde la laptop:

- `npm run respaldo -- activar`: una sola vez. Crea el almacén privado y la clave en Vercel; empieza con la siguiente publicación.
- `npm run respaldo -- lista` y `npm run respaldo -- comprobar`: qué hay guardado, y si todo se puede abrir. No cambian nada.
- `npm run respaldo -- restaurar --en=local` (o `--en=<ref de Supabase>`): repone lo que falta desde el último respaldo; `--fecha=2026-12-30` elige otro día. No borra ni pisa nada, y también devuelve lo que se haya borrado a propósito desde entonces. En un proyecto nuevo, aplica antes las migraciones.
- `npm run respaldo -- bajar <carpeta>`: copia todo, cifrado, a la computadora. Con `--desde=<carpeta>` las demás órdenes leen de ahí, sin Vercel.

`BACKUP_KEY` está en Vercel y en `web/.env.local`. Si se pierde en los dos sitios, los respaldos no se pueden abrir.

## Verificar

`npm run lint` · `npm run typecheck` · `npm test` · `npm run build` (lo mismo que corre CI).

### Pruebas de recorrido

`npm run e2e` abre un navegador y usa la app como una persona: cuentas, camino al examen, mazo grande, repaso sin conexión, subir y subrayar un PDF, tutor, ejercicios, simulacros, técnicas y accesibilidad. Corre solo en local, no en GitHub Actions, y tarda uno o dos minutos.

- Antes: base local en marcha y al día (`npm run db -- migration up`) y el worker cerrado. La primera vez, `npx playwright install chromium`.
- Usa un Gemini falso: no gasta cuota. Crea cuentas `@e2e.estudiora.test` y las borra al terminar; se niega a correr si la base no es la local o si hay generaciones en cola.
- Una sola prueba: `npm run e2e -- examen`. Sin volver a compilar: `npm run e2e -- --sin-compilar`. Si algo falla, las capturas quedan en `e2e/.salida/`.
- En tamaño de teléfono: `E2E_MOVIL=1 npm run e2e` los corre como iPhone (WebKit, el motor de Safari) y como Android. Para el iPhone, `npx playwright install webkit`; o, sin instalarlo, un servidor de Playwright que ya lo tenga (imagen `mcr.microsoft.com/playwright`) en `E2E_WEBKIT_WS`. El repaso sin conexión no se prueba en WebKit, porque Playwright no sabe cortarle la red. Nada de esto reemplaza probar en un teléfono real.

## Base de datos

- Migraciones en `supabase/migrations/`; reversión de cada una en `supabase/rollbacks/`.
- Tests SQL (aislamiento por fila, auditoría, alta con edad mínima): `DATABASE_URL=postgres://… supabase/tests/run.sh` sobre una base vacía. Usan una imitación mínima de Supabase (`supabase/tests/shim.sql`); CI los corre en Postgres 16.

## Cuentas (FU-02)

Registro con correo verificado, edad mínima 16 y consentimientos versionados; entrar con límite de intentos; recuperar y cambiar contraseña (cierra las demás sesiones); página "Mi cuenta". Spec: `../docs/spec/cuentas-archivos/`.
