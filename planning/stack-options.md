---
type: Stack Sheet
title: Opciones de stack — Estudio IA
description: Tres opciones de stack con trade-offs para la app de estudio con IA; la elección es de Diego.
tags: [proyecto, stack, hitl]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:50:00Z }
stale_after: 2026-12-28T00:00:00Z
sources:
  - id: case-ai
    resource: stacks/cases/ai-app-rag-agents.md
    title: ABM — Caso apps con IA (RAG/agentes)
  - id: case-saas
    resource: stacks/cases/saas-web-app.md
    title: ABM — Caso web app SaaS
  - id: llm
    resource: stacks/llm-providers.md
    title: ABM — Proveedores LLM
---

# Opciones de stack — Estudio IA

Basado en los casos "apps con IA" y "web app SaaS" del catálogo ABM[^case-ai][^case-saas]. Precios y versiones vienen del catálogo (vigente hasta 2026-12-28) y **no se re-verificaron hoy** (no-verificado).

| Capa | A. Rápida y barata (recomendada) | B. Pro / escalable | C. Self-hosted low-cost |
|---|---|---|---|
| Frontend | Framework web full-stack (Next.js) + Tailwind | Igual, con UI de citas y feedback más trabajada | Igual (mismo código) |
| Backend | Rutas del mismo framework (TypeScript) | Servicio Python dedicado (FastAPI) para ingesta, OCR y generación + frontend aparte | Mismo servicio Python en contenedor |
| Datos y vectores | Postgres gestionado (Supabase) con pgvector + storage de archivos incluido | Postgres gestionado (Neon/Supabase) con pgvector + cola de trabajos | Postgres + pgvector en Docker, archivos en disco/objeto propio |
| Auth | Auth incluida del BaaS | IdP gestionado (Clerk/Auth0) | Self-hosted (OIDC) |
| LLM | Gateway con modelo económico para generar y uno potente para planificar[^llm] | Gateway con routing costo/calidad, varios proveedores, evals | Gateway con modelo abierto local o API externa |
| OCR / extracción | Extracción de texto de PDF + visión del LLM para imágenes | Servicio de OCR dedicado + visión del LLM | OCR open source local |
| Deploy | PaaS con tier gratuito | Contenedores con autoscaling | VPS único |
| Costo aprox./mes | $0–30 + tokens | $150–800+ | $6–24 de VPS + tokens |
| Curva | Media | Alta | Media-alta |

## Trade-offs

- **A** sale más rápido: un solo lenguaje y un solo repo, auth, base de datos, vectores y archivos en un mismo servicio gestionado. Límite: procesar libros grandes en funciones serverless puede chocar con tiempos máximos; se resuelve con trabajos en segundo plano cuando haga falta.
- **B** separa la ingesta pesada (OCR, troceo, generación por lotes) en Python, que tiene mejores librerías de PDF y OCR. Más piezas que operar; sobra para validar la idea.
- **C** es lo más barato en infraestructura fija, pero exige operar servidor, base de datos y copias de seguridad; los modelos locales suelen rendir peor generando preguntas fieles al material.

## Recomendación

**A**, porque en ceremonia MVP lo que importa es validar si las flashcards y simulacros salen buenos con material real. La lógica de negocio (qué se recupera, cómo se cita, la metodología) queda separada del proveedor para migrar a B si la ingesta crece. Aplicada como default; confirmar en P-006.

[^case-ai]: ABM — Caso apps con IA (RAG/agentes)
[^case-saas]: ABM — Caso web app SaaS
[^llm]: ABM — Proveedores LLM
