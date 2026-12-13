---
type: Risks
title: Riesgos — Estudio IA
description: Riesgos del MVP de la app de estudio con probabilidad, impacto y mitigación.
tags: [proyecto, riesgos]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:45:00Z }
---

# Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| RK-01 | La IA inventa preguntas o respuestas que no están en el material. | Alta | Alto | Generación con recuperación de pasajes, cita obligatoria y verificación de que la cita existe (FU-04); set de evals por materia. |
| RK-02 | Costo de tokens alto al procesar libros enteros. | Media | Alto | Trocear e indexar una vez; generar por tema a demanda; modelo económico para generar; tope de gasto por usuario; ledger de tokens. |
| RK-03 | OCR de mala calidad en apuntes a mano o fórmulas matemáticas. | Alta | Medio | Mostrar el texto extraído para corregir; probar con material real de Diego antes de elegir la vía de OCR. |
| RK-04 | Copyright de libros subidos. | Media | Medio | Material privado por cuenta, sin compartir; aviso de uso personal. |
| RK-05 | Prompt injection escondido en un PDF subido. | Baja | Medio | Contenido recuperado delimitado como dato; sin tools de acción en el flujo de generación. |
| RK-06 | Datos personales de estudiantes (cuentas, progreso). | Media | Medio | Módulo de cuentas en SDD con revisión humana; mínimos datos; auth gestionada. |
| RK-07 | La "mejor metodología" es subjetiva y puede no convencer. | Media | Medio | Reglas basadas en evidencia (recuperación activa, repetición espaciada, intercalado) visibles y editables por el estudiante. |
