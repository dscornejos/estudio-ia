---
type: Pending Queue
title: Cola de pendientes
description: Decisiones no bloqueantes acumuladas para el humano, cada una con su default ya aplicado.
tags: [turbo, pendientes]
status: draft
generated: { by: process:abm-pending, at: 2026-12-13T15:26:24Z }
---

# Cola de pendientes

Cada ítem ya tiene su default aplicado. Responde solo si quieres cambiarlo (`abm pending resolve P-00N --answer "..."`).

| ID | Tipo | Contexto | Default aplicado | Alternativa | Impacto si no se responde | Estado |
|---|---|---|---|---|---|---|
| P-001 | decisión | Metodología: ¿Qué tan claro está el problema y la solución? | nivel 1 | otro nivel 0–2 | puede cambiar el modo de algún módulo | abierto |
| P-002 | decisión | Metodología: ¿Para qué vida útil se construye? | nivel 1 | otro nivel 0–2 | puede cambiar el modo de algún módulo | abierto |
| P-003 | decisión | Metodología: ¿Cuánta gente coordina sobre este módulo? | nivel 0 | otro nivel 0–2 | puede cambiar el modo de algún módulo | abierto |
| P-004 | decisión | Metodología: ¿Sobre qué se construye? | nivel 0 | otro nivel 0–2 | puede cambiar el modo de algún módulo | abierto |
| P-005 | decisión | Metodología: ¿Cuánta libertad tiene el agente para decidir el cómo? | nivel 0 | otro nivel 0–2 | puede cambiar el modo de algún módulo | abierto |
| P-006 | decisión | Stack: elegir entre las 3 opciones de planning/stack-options.md | Opción A (vibe coder: framework web full-stack + Postgres gestionado con pgvector + auth incluida) | B pro/escalable o C self-hosted | — | resuelto: Opción A confirmada por Diego en el hilo, 2026-12-14 |
| P-007 | decisión | Plataforma: web responsive primero, app móvil nativa después | web responsive (sirve en el móvil por navegador) | app móvil nativa desde el inicio | — | abierto |
| P-008 | decisión | Roles: solo estudiante individual en el MVP | un rol, material privado por cuenta | grupos de estudio / docentes | — | abierto |
| P-009 | decisión | Idioma de la interfaz y de lo generado | español; lo generado sigue el idioma del material | multi-idioma desde el inicio | — | abierto |
| P-010 | decisión | Presupuesto mensual del MVP | bajo: tiers gratuitos + tope de gasto en tokens | presupuesto definido por Diego | — | abierto |
| P-011 | decisión | Proveedor LLM detrás del gateway | Claude (modelo económico para generar, modelo potente para planificar metodología) | otro proveedor | — | abierto |
| P-012 | propuesta de alcance | Copyright: libros subidos son privados del usuario y nunca se comparten entre cuentas | privado por cuenta | biblioteca compartida (fuera del MVP) | — | abierto |
| P-013 | aprobación | Aprobar plan de init-project (FU-01..05, DU-01..06, 4 milestones) | aprobar y empezar FU-01 tras confirmar stack | — | — | abierto |
| P-014 | decisión | Embeddings: el proveedor LLM no ofrece embeddings; MVP con búsqueda de texto completo | texto completo (Postgres, español) y columna embedding lista | proveedor de embeddings externo desde el inicio | — | abierto |
| P-015 | decisión | FU-02: el token de una sesión cerrada sigue valiendo ante PostgREST hasta que caduca (jwt_expiry 3600 s) | mantener 3600 s en desarrollo; revisar antes de producción | bajar jwt_expiry a 600 s en producción | medio | abierto |
| P-016 | decisión | Límite por archivo: Supabase gratis permite máx. 50 MB; la spec dice 100 MB | 100 MB en código; pedir a Diego 50 MB en gratis o Pro | 50 MB mientras sea plan gratuito | en plan gratuito los buckets no aceptan más de 50 MB | resuelto: 50 MB mientras sea plan gratuito (Diego, 2026-12-14); 100 MB al pasar a Pro |
| P-017 | decisión | OCR de escaneos y apuntes a mano (design_docs/ingesta.md) | visión de Claude vía pasarela, tras FU-04 y prueba con material real | Tesseract local | páginas escaneadas quedan sin texto hasta entonces | resuelto: lector local siempre y visión con IA a pedido (design_docs/ingesta.md) |
| P-018 | decisión | Despliegue del worker de ingesta y antivirus ClamAV (contenedor sin red salvo Supabase y clamd) | proceso Node aparte; plataforma a decidir en deploy | función programada del proveedor | sin worker desplegado, los archivos quedan en cola | abierto |
| P-019 | propuesta de alcance | Rutas duplicadas: /materias (datos reales, FU-03) y /estudio/[cursoId]/material (simulado, #4) | /materias manda; /estudio enlaza o consume /api/courses y /api/uploads | mover la UI de /materias dentro de /estudio | dos pantallas de material distintas | abierto |
| P-050 | propuesta de alcance | FU-05: la superficie agéntica usa la cookie de sesión de la persona; un token de agente con alcance limitado exige cambiar auth | cookie por entorno, sin cambios de auth | token de agente (PAT) revocable con scopes, vía SDD | secreto de larga vida en manos del agente | abierto |
| P-051 | decisión | Gemini en nivel gratuito (pedido por Diego para probar): Google puede usar lo enviado para mejorar sus productos, y la spec prohíbe entrenar con material de usuarios | Gemini gratis solo en desarrollo con material propio; en producción Claude o Gemini de pago | — | privacidad y cumplimiento de la spec | abierto |
| P-053 | decisión | Estudiora en la nube: el antivirus ya está hecho (design_docs/antivirus.md) y falta activarlo con npm run nube y probarlo publicado; la extracción sigue sin aislamiento de red | Aceptarlo mientras el registro esté cerrado y solo Diego suba material propio | — | Antes de abrir el registro hay que resolverlo | abierto |
| P-052 | revisión | DU-07: el tutor no se ha probado con Gemini real; la clave está solo en la laptop de Diego | fusionar con pruebas simuladas y verificar en la laptop | — | calidad, tiempo de espera y formato de la respuesta | abierto |
| P-054 | propuesta de alcance | Repasos, respuestas de práctica, sesiones de técnicas y mensajes del tutor no tienen tope de filas por cuenta; la base gratuita admite 500 MB | Aceptarlo mientras el registro esté cerrado | Tope diario por cuenta en la base | Antes de abrir el registro hay que resolverlo | resuelto: Topes por cuenta en la migración 20261229180000_topes.sql (design_docs/antivirus.md) |
| P-055 | decisión | El plan gratuito de Supabase da 1 GB de archivos y 500 MB de base para todo el proyecto; la spec promete 1 GB por cuenta | Mantener 1 GB por cuenta mientras el registro esté cerrado | Bajar la cuota (por ejemplo 50 MB por cuenta) o pagar el plan Pro | Con el registro abierto, una o dos cuentas llenas dejan sin espacio a todas | abierto |
