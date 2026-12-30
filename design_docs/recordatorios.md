---
type: Design
title: Recordatorios de repaso en el celular
description: Cómo se activan, cuándo salen y qué guarda Estudiora para los avisos diarios.
tags: [web, avisos]
status: draft
generated: { by: claude-code/sonnet-5.6, at: 2026-12-30T17:10:00Z }
stale_after: 2027-06-30T00:00:00Z
sources:
  - { id: webkit-push, resource: "https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/", title: "Web Push for Web Apps on iOS and iPadOS" }
  - { id: web-push, resource: "https://github.com/web-push-libs/web-push", title: "web-push 4.0.0" }
---

# Recordatorios de repaso

Plan y decisiones de la unidad REC-3012.

## Qué hace

- Aviso web (Web Push) al celular o la computadora. Cada persona lo activa en cada dispositivo desde **Mi cuenta** y lo apaga ahí mismo; cerrar sesión también lo apaga.
- En iPhone y iPad solo funciona con la app agregada a la pantalla de inicio, desde iOS 16.4 [^webkit-push].
- Hora elegida (de Lima), una para toda la cuenta. Como mucho un aviso al día, solo si hay tarjetas por repasar y la meta diaria no está cumplida.
- El aviso dice cuántas tarjetas tocan; no nombra cursos ni muestra contenido (se ve con la pantalla bloqueada).

## Cómo sale

1. `pg_cron` (cada 10 minutos) ejecuta `ping_reminders()`. Si a alguien le toca, `pg_net` llama a `POST /api/reminders/run`.
2. La app reclama a quién atender (`claim_reminders`, marca el día) y envía con `web-push` [^web-push].
3. Ventana de 3 horas desde la hora elegida: si el reloj falló, no avisa de madrugada. Un envío que falla no se reintenta ese día.

Se usa el reloj de la base porque la tarea programada de Vercel en el plan gratuito corre una vez al día.

## Claves y seguridad

- Las claves VAPID y el secreto del reloj viven en `reminder_config` (solo clave de servicio). Las VAPID se crean solas la primera vez. No hay variables de entorno nuevas.
- `app_url` lo escribe la app publicada en https al activar un dispositivo: en una base local queda vacío y el reloj no llama a nadie.
- La dirección de cada suscripción la manda el navegador; solo se admiten los servicios de avisos de Apple, Google, Mozilla y Microsoft (en la app y en la base).
- Restaurar o recrear la base cambia las claves: hay que activar de nuevo en cada dispositivo.

## Límites

- Cuenta repasos vencidos y nuevas hasta la meta, como la portada; no lee el camino al examen.
- Si la suscripción del navegador caduca, la pantalla muestra «Activar» de nuevo.
- Sin probar en un iPhone real.

[^webkit-push]: WebKit, Web Push for Web Apps on iOS and iPadOS.
[^web-push]: Biblioteca web-push 4.0.0.
