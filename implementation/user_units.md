---
type: Work Units
title: Unidades de trabajo (FU/DU) — Estudio IA
description: FU y DU de la app de estudio con criterios de aceptación ligados a la completitud del perfil software-app.
tags: [proyecto, unidades]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:55:00Z }
---

# Unidades de trabajo

Completitud (perfil software-app): backend + frontend, flujo de punta a punta con estados vacíos y de error, capacidad en `ads.yaml` operable por agentes, quality gate, tests de rutas críticas y tokens en el ledger.

## Foundation Units

| ID | Unidad | Modo | Aceptación |
|---|---|---|---|
| FU-01 | Scaffolding del stack elegido, contenedores, CI con `./abm check` | IDD | La app arranca en local con un comando; CI en verde. |
| FU-02 | Cuentas y aislamiento por usuario (auth, políticas por fila); spec en `docs/spec/cuentas-archivos/` | SDD + revisión humana | Un usuario no puede leer material de otro (test); sin datos sensibles en logs. |
| FU-03 | Modelo de datos e ingesta: cursos, documentos, trozos con embeddings, almacenamiento de archivos | IDD | Migraciones reversibles; un PDF de ejemplo queda indexado y buscable. |
| FU-04 | Gateway LLM + generación con citas verificadas + ledger de tokens + tope de gasto | IDD | Cada ítem generado trae cita a un trozo existente; los ítems sin respaldo se descartan; tokens registrados. |
| FU-05 | Superficie agéntica base (ads.yaml, skill operate, MCP) | IDD | `./abm ads-check` y `./abm agent-conformance` en verde. |
| FU-06 | Persistencia de lo generado (plan, ítems, repasos, simulacros) y trabajos de generación en el worker | IDD | Un trabajo de generación guarda ítems con trozo y cita; borrar el archivo deja el ítem sin cita; otra cuenta no ve nada (tests SQL). |

## Deliverable Units

| ID | Unidad | Modo | Aceptación |
|---|---|---|---|
| DU-01 | Biblioteca: subir material a un curso y ver el texto extraído y su tipo | IDD | Subir PDF/imagen/texto, ver progreso, corregir tipo; estados vacío y de error (archivo ilegible, demasiado grande). |
| DU-02 | Plan de estudio: materia detectada + metodología recomendada con explicación | IDD | Con material de medicina y de matemática se proponen metodologías distintas y justificadas; editable. |
| DU-03 | Flashcards con cita y repaso espaciado | IDD | Generar mazo de un tema, repasar, la próxima fecha se calcula; cada tarjeta enlaza a su página. |
| DU-04 | Simulacros al estilo de exámenes pasados, cronometrados y corregidos | IDD | Con un examen pasado subido, el simulacro imita su formato; corrección con retroalimentación y cita. |
| DU-05 | Ejercicios con solución paso a paso | IDD | Ejercicios derivados de libros/exámenes, con solución y cita; LaTeX renderiza en matemática. |
| DU-06 | Progreso por tema y próximos repasos | IDD | Dominio por tema calculado de flashcards y simulacros; estado vacío si no hay actividad. |
