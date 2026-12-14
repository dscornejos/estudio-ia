---
type: Guide
title: Probar cuentas contra un Supabase real
description: Pasos para levantar Supabase en local o en un proyecto de desarrollo y probar registro, inicio de sesión y Mi cuenta de punta a punta.
tags: [guía, pruebas, supabase, fu-02]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:30:00Z }
stale_after: 2027-03-14T00:00:00Z
sources:
  - id: supabase-cli
    resource: https://supabase.com/docs/guides/local-development
    title: Supabase — Local development
---

# Probar cuentas contra un Supabase real

FU-02 se verificó con tests SQL y una prueba de humo sin backend. Falta la prueba de punta a punta con un Supabase de verdad. Hay dos caminos; el A no toca nada en la nube.

## Camino A: Supabase local (recomendado)

Requisitos: Docker en marcha, Node 22 y `openssl`[^supabase-cli].

```bash
cd web
npm install
npm run db -- start          # descarga imágenes la primera vez; aplica las migraciones
./scripts/env-local.sh       # crea .env.local con URL, clave pública, SITE_URL y secreto
npm run dev -- -H 127.0.0.1  # abre http://127.0.0.1:3000
```

- Los correos no salen a internet: se ven en Mailpit, en <http://127.0.0.1:54324>.
- Usa `127.0.0.1` y no `localhost`, porque la lista de redirecciones de `supabase/config.jsonc` está con esa dirección.
- Para empezar de cero: `npm run db -- db reset`.

## Camino B: proyecto de desarrollo en la nube

Solo si no hay Docker. Crea un proyecto **de desarrollo** (nunca el de producción) y:

1. `npx supabase link --project-ref <ref>` y `npx supabase db push` para aplicar las migraciones.
2. En Authentication del panel, replica lo de `supabase/config.jsonc`: confirmación de correo, contraseña de 10 con letras y números, cambio seguro, caducidad de enlaces de 30 min, y añade `http://127.0.0.1:3000/auth/confirm` a las URLs de redirección.
3. Crea `web/.env.local` a mano con la URL y la clave pública del proyecto, `SITE_URL=http://127.0.0.1:3000` y `LOGIN_THROTTLE_SECRET` (`openssl rand -hex 32`).

Los correos sí se envían, con el límite del servidor de correo de prueba del proveedor.

## Lista de pruebas

| # | Prueba | Resultado esperado | REQ |
|---|---|---|---|
| 1 | Registrarse con datos válidos | Mensaje "revisa tu correo"; el correo llega a Mailpit | 001 |
| 2 | Abrir el enlace del correo | Entra a `/cuenta` con tu nombre | 001 |
| 3 | Registrarse respondiendo "No" a 16+ | Mensaje de edad; en Studio (<http://127.0.0.1:54323>) no aparece el correo en `auth.users` | 002 |
| 4 | Registrarse otra vez con el mismo correo | Mismo mensaje que en 1 (no revela que existe) | 001 |
| 5 | Entrar antes de confirmar | "Confirma tu correo…" | 001 |
| 6 | 5 contraseñas malas seguidas | Al sexto intento: "Demasiados intentos…" | 005 |
| 7 | Recuperar contraseña y abrir el enlace | Lleva a `/actualizar-clave`; tras cambiarla, otra sesión abierta queda fuera | 008 |
| 8 | Reusar el mismo enlace de recuperación | `/entrar` con "El enlace no es válido o ya caducó" | 008 |
| 9 | En Mi cuenta, cambiar el nombre y los correos opcionales | Se guardan; en `consents` aparece una fila nueva | 043 |
| 10 | Cerrar sesión e ir a `/cuenta` | Redirige a `/entrar` | 006 |
| 11 | En Studio, revisar `audit_log` | Filas de signup, login, profile_update, consent_change, password_change y logout | 048 |
| 12 | Revisar la salida del servidor de `npm run dev` | Sin correos ni contraseñas en los logs | 045 |

Si algo falla, anota el número de la prueba y el mensaje que viste.

[^supabase-cli]: Supabase — Local development
