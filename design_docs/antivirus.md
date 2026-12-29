---
type: Design Doc
title: Antivirus en la nube y topes de datos por cuenta
description: ClamAV en una máquina aislada del plan gratuito, opciones descartadas, mediciones, topes por cuenta y qué falta para abrir el registro.
tags: [seguridad, antivirus, cuotas]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T14:55:00Z }
stale_after: 2027-03-29T00:00:00Z
sources:
  - { id: sandbox, title: "Vercel Sandbox: precios y límites", resource: "https://vercel.com/docs/sandbox/pricing" }
  - { id: clamav, title: "ClamAV: requisitos de memoria", resource: "https://docs.clamav.net/manual/Installing/Docker.html" }
  - { id: virustotal, title: "VirusTotal: API pública y privada", resource: "https://docs.virustotal.com/reference/public-vs-premium-api" }
  - { id: supabase, title: "Supabase: precios y límites", resource: "https://supabase.com/pricing" }
---

# Antivirus en la nube y topes de datos por cuenta

Resuelve la parte de antivirus de P-053 y el tope de filas de P-054.

## Antivirus: opciones

| Opción | Costo | Por qué sí o no |
|---|---|---|
| **ClamAV en Vercel Sandbox** (elegida) | 0 en el plan Hobby | Máquina aislada del mismo proveedor; el archivo no sale a otra empresa. Al agotar el cupo se pausa y no cobra[^sandbox] |
| ClamAV dentro de la función | 0 | No cabe: recomienda 3-4 GB de memoria[^clamav] |
| VirusTotal, API pública | 0 | 500 consultas al día, sin uso comercial[^virustotal], y los archivos se comparten con terceros |
| Servicios de análisis por API | De pago para archivos de más de 10-25 MB (`no-verificado`: precio exacto) | Contratar un servicio y enviarle material privado |
| Servidor propio con clamd | Mensual | El código ya lo admite (`CLAMAV_HOST`) |

## Cómo funciona

- `ANTIVIRUS=vercel-sandbox` lo activa. Sin la variable, la app sigue como antes (solo la firma de prueba EICAR). `npm run nube` guarda la variable; fusionar el código no la activa.
- Una sola máquina con nombre (`estudiora-antivirus`, 2 CPU, 4 GB). Se apaga a los 5 minutos y al volver conserva instalación y firmas.
- Con un archivo dentro, la red solo permite el servidor de firmas. La red se abre únicamente para instalar, sin ningún archivo.
- El archivo se analiza sin privilegios y se borra al terminar, también si falla. Los archivos van de uno en uno.
- Las firmas se renuevan cada 24 h; con más de 7 días no se analiza.
- Si no se puede analizar, el archivo **no** pasa: se reintenta y, al quinto intento, queda en error.

## Medido (29 dic 2026, máquinas de prueba reales, ya borradas)

| Caso | Resultado |
|---|---|
| Instalar la primera vez | 8 s |
| Archivo limpio, primera vez con descarga de firmas | 16 s |
| Virus de prueba suelto y dentro de un DOCX | detectado, 9 s |
| 50 MB | 11 s |
| Dos a la vez | 18 s el segundo |
| Apagar y volver a encender | conserva instalación y firmas |
| Otra web desde la máquina con la red restringida | bloqueada |

Cada archivo gasta unos 10 s de procesador. El cupo gratuito es de 5 h al mes[^sandbox]: unos 1800 archivos entre todas las cuentas. Si se agota, no se procesan archivos hasta que se renueve.

**No verificado:** la app publicada con la variable activa (credencial automática del proveedor). La app compilada se probó contra un proveedor simulado.

## Topes por cuenta

| Qué | Tope | Dónde |
|---|---|---|
| Archivos y láminas | 1 GB (ya existía) | `create_upload`, `create_diagram` |
| Texto extraído | 10 millones de caracteres por archivo, 40 por cuenta | `web/lib/ingest/pipeline.ts` |
| Repasos y respuestas de práctica | 3000 al día cada uno | `count_write` |
| Mensajes del tutor | 600 al día (pregunta y respuesta cuentan aparte) | `count_write` |
| Intentos de simulacro | 50 al día | `count_write` |
| Técnicas, temas, trabajos y otras filas que se acumulan | de 50 a 2500 al día | migración `20261229180000_topes.sql` |

El total de por vida es 100 veces el diario. Lo que escribe el worker no cuenta. Los repasos sin conexión que pasen del tope se quedan en el dispositivo y se envían otro día.

## Antes de abrir el registro

- **El espacio gratuito es de todo el proyecto, no por cuenta:** 1 GB de archivos y 500 MB de base[^supabase]. La cuota de 1 GB por persona solo se puede cumplir con una cuenta llena. Hay que bajar la cuota o pagar el plan; es decisión de Diego (P-055).
- La extracción de texto sigue en un proceso hijo sin aislamiento de red propio (la otra mitad de P-053).

[^sandbox]: Vercel Sandbox, precios y límites, consultado el 29 dic 2026.
[^clamav]: Documentación de ClamAV.
[^virustotal]: Documentación de VirusTotal.
[^supabase]: Supabase, precios.
