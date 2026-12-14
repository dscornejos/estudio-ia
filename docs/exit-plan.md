---
type: Concept
title: Plan de salida por proveedor
description: Cómo mover Estudio IA fuera de cada proveedor sin reescribir la lógica.
status: draft
generated: { by: claude-code/web, at: 2026-12-14T04:12:00Z }
stale_after: 2027-03-14T00:00:00Z
---

# Plan de salida

- **Base de datos, auth y archivos (Supabase):** es Postgres estándar; el esquema y las políticas RLS están en `web/supabase/migrations/`. Salida: `pg_dump` + otro Postgres gestionado; Auth y Storage requieren reemplazo (el acceso va por `web/lib/supabase`).
- **LLM (Anthropic):** todo pasa por la pasarela `web/lib/llm`; cambiar de proveedor es tocar solo ese módulo.
- **Superficie agéntica:** `ops/mcp_server.py` solo usa la biblioteca estándar de Python y la API HTTP de la app; no depende de ningún proveedor.
- **Hosting de la app:** Next.js corre en cualquier Node; la plataforma aún no está decidida (P-018).
- No verificado: ejecución real de la exportación; se probará antes de producción.
