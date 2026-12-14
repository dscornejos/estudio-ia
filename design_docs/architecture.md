---
type: Design Doc
title: Arquitectura — Estudio IA
description: Componentes, flujos de ingesta y generación, integraciones y superficie agéntica de la app de estudio.
tags: [diseño, arquitectura]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:00:00Z }
---

# Arquitectura

Stack A confirmado por Diego (2026-12-14): framework web full-stack (Next.js 16, TypeScript) + Supabase (Postgres, pgvector, Auth, Storage) + Claude vía pasarela propia. Versiones verificadas en npm el 2026-12-14: next 16.5.1, @supabase/supabase-js 2.120.0, @supabase/ssr 0.12.7, supabase CLI 3.6.0, @anthropic-ai/sdk 1.20.0.

```mermaid
flowchart LR
  U[Estudiante - navegador] -->|HTTPS + cookie| W[Next.js: páginas y /api]
  W -->|RLS por usuario| DB[(Postgres + pgvector)]
  W -->|URL firmada| S[(Storage privado)]
  W -->|encola| Q[jobs]
  Q --> K[Worker de ingesta y generación]
  K --> S
  K --> DB
  K --> G[Pasarela LLM]
  G -->|sin retención| L[Proveedor LLM]
  A[Agente externo] -->|MCP / CLI --json| W
```

## Componentes

| Componente | Responsabilidad |
|---|---|
| Web (`web/app`) | UI en español, Route Handlers `/api`, sesión por cookie. |
| Pasarela LLM (`web/lib/llm`) | Único punto de salida al modelo: elige modelo por rol, pide salida estructurada (JSON Schema) con fallback del servidor ante rechazos, registra tokens en `llm_usage` (también de llamadas fallidas), aplica tope mensual por cuenta (`LLM_MONTHLY_TOKEN_CAP`, 429). Sin logs de contenido. Errores con código estable (`LlmError.code`). |
| Ingesta | Extrae texto por página de PDF; imágenes y escaneos vía visión del modelo; trocea (≈ 800-1200 tokens con solape) y guarda `chunks` con su página. |
| Recuperación | Búsqueda de texto completo (`spanish`) por curso y tema en el MVP; híbrida con embeddings cuando se elija proveedor (P-014). |
| Generador (`web/lib/study/core`) | Entrada: texto por página. Clasifica la materia, elige metodología por tabla, genera flashcards, ejercicios y simulacros (formato inferido de exámenes pasados) por bloques de páginas; material delimitado como dato, salida validada con zod, cita literal verificada en la página y descarte de lo no respaldado o copiado > 50 palabras. |
| Metodología | Clasifica la materia y elige técnicas de un catálogo basado en evidencia (recuperación activa, repetición espaciada, intercalado, ejemplos resueltos, casos clínicos, práctica con exámenes). El catálogo es código y datos, no texto libre del modelo. |
| Worker | Consume `jobs` con reintentos. En el MVP corre como proceso Node aparte del mismo repo; plataforma de despliegue por decidir en `deploy`. |

## Decisiones

- **Modelo:** `claude-opus-5-5` para ambos roles por defecto, configurable por entorno (`LLM_GENERATION_MODEL`, `LLM_PLANNING_MODEL`). Pasar a un modelo más barato para generar lo decide Diego (P-011).
- **Proveedor:** `LLM_PROVIDER=gemini` cambia a Gemini (`@google/genai` 3.9.0, verificado en npm el 2026-12-14) con `GEMINI_API_KEY` y `gemini-3.5-flash` por defecto, que tiene nivel gratuito. Diego lo pidió el 2026-12-14 para probar sin pagar. En el nivel gratuito Google puede usar lo enviado para mejorar sus productos, así que solo sirve para desarrollo con material propio; con material de usuarios hace falta el nivel de pago o Claude (P-051). El cliente reintenta 429 y 5xx tres veces (10, 30 y 60 s) antes de devolver `llm_rate_limited`.
- **Embeddings:** el proveedor LLM elegido no ofrece embeddings; el MVP arranca con búsqueda de texto completo y deja la columna `embedding` lista (P-014).
- **Fuentes tipográficas del sistema**, sin cargar fuentes de terceros (privacidad y build sin red).
- **Cache Components activado** (por defecto en la plantilla de Next 16): rutas dinámicas usan `connection()` o APIs de request.

## Riesgos técnicos

- Tiempo máximo de funciones serverless con libros grandes → ingesta en worker, no en el request.
- OCR de apuntes a mano y fórmulas → probar con material real antes de DU-01 (RK-03).
