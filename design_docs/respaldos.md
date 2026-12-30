---
type: Design Doc
title: Respaldos automáticos
description: Dónde y cómo se guardan los respaldos diarios de la base y los archivos, cómo se restauran, cuánto duran y qué riesgos quedan.
tags: [respaldos, datos, seguridad]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-30T17:10:00Z }
stale_after: 2027-03-30T00:00:00Z
sources:
  - { id: blob, title: "Vercel Blob: precios y límites", resource: "https://vercel.com/docs/vercel-blob/usage-and-pricing" }
  - { id: privado, title: "Vercel Blob: almacenes privados", resource: "https://vercel.com/docs/vercel-blob/private-storage" }
---

# Respaldos automáticos

Si se pierde el proyecto de Supabase, o se borra algo por error, los datos se recuperan con una orden.

## Dónde se guardan

| Opción | Costo | Por qué sí o no |
|---|---|---|
| **Almacén privado de Vercel** (elegida) | 0 hasta 1 GB, sin cobro al pasarse[^blob] | Otro proveedor que el de los datos, no depende de la laptop y la app ya corre ahí. Leer exige credenciales[^privado] |
| GitHub Actions | Minutos del plan | Gasta los minutos que Diego cuida y pone la clave de la base en un tercer sitio |
| Tarea programada en la laptop | 0 | Solo funciona con la laptop encendida. Queda como copia extra (`npm run respaldo -- bajar`) |
| El propio Supabase | 0 | Se pierde junto con lo que protege |

## Cómo funciona

1. Una tarea diaria (3 a. m. de Lima) llama a `/api/respaldos/run`, protegida con `CRON_SECRET`.
2. `backup_snapshot()` copia en una sola transacción todas las tablas de `public`, las cuentas (con el resumen de la contraseña, nunca la contraseña) y la lista de archivos. Las tablas nuevas entran solas. Quedan fuera los intentos de entrada, las respuestas a medias de la IA y los propios respaldos.
3. La app la comprime, la cifra (AES-256-GCM con `BACKUP_KEY`), la guarda y **la vuelve a leer y abrir**: si no coincide o faltan filas, queda como error.
4. Los archivos se suben una sola vez, cifrados y con un nombre que no dice nada. Si no alcanza el tiempo, otra llamada sigue donde quedó.
5. «Mi cuenta» dice cuándo fue el último. Con más de dos días de atraso, avisa.

## Cuánto duran

Se conservan 30 días. Lo que alguien borra desaparece de los respaldos al vencer la última copia que lo tenía, dentro de los 35 días de REQ-042. Se deja de subir archivos a los 900 MB, porque pasarse de 1 GB bloquea el almacén 30 días[^blob]; ese caso queda en `backup_runs.error_code`.

## Restaurar

`npm run respaldo -- restaurar --en=<destino>` crea las cuentas con el mismo identificador y contraseña, agrega las filas que falten y sube los archivos que falten. No borra ni pisa nada. Antes de escribir comprueba que el destino tenga las migraciones, y al final dice qué no pudo reponer. Para volver a un estado anterior, se restaura en un proyecto vacío.

En un proyecto nuevo, además: aplicar las migraciones antes, y después apuntar Vercel a él (dirección y claves de Supabase).

## Riesgos que quedan

- La clave vive en Vercel y en `web/.env.local` de la laptop. Quien entre a la cuenta de Vercel puede abrir los respaldos; ya podía leer la base con la clave de Supabase que también está ahí.
- Entre un respaldo y el siguiente se puede perder hasta un día de avances.
- La copia se arma en memoria: con la base cerca de los 500 MB del plan gratuito habría que partirla (`no-verificado` a ese tamaño).

[^blob]: Vercel Blob: precios y límites, consultado el 2026-12-30.
[^privado]: Vercel Blob: almacenes privados, consultado el 2026-12-30.
