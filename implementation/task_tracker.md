---
type: Task Tracker
title: Seguimiento de tareas — Estudio IA
description: Todas las FU/DU de la app de estudio agrupadas por milestone, con su estado.
tags: [proyecto, tracker]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:55:00Z }
---

# Task tracker

| ID | Type | Unit | Milestone | Status |
|----|------|------|-----------|--------|
| FU-01 | FU | Scaffolding + CI | M1 Base | done |
| FU-02 | FU | Cuentas y aislamiento | M1 Base | done |
| FU-03 | FU | Datos e ingesta (subida, extracción por página, búsqueda; OCR planificado) | M1 Base | done |
| FU-04 | FU | Gateway LLM + citas + tokens | M1 Base | done |
| FU-05 | FU | Superficie agéntica base | M1 Base | done |
| FU-06 | FU | Guardar lo generado: plan, ítems, repasos, simulacros; trabajos de generación en el worker | M1 Base | review |
| DU-01 | DU | Biblioteca de material | M2 Material y plan | done |
| DU-02 | DU | Plan de estudio por materia | M2 Material y plan | review |
| DU-03 | DU | Flashcards + repaso espaciado | M3 Práctica | review |
| DU-04 | DU | Simulacros | M3 Práctica | review |
| DU-05 | DU | Ejercicios | M3 Práctica | review |
| DU-06 | DU | Progreso | M4 Seguimiento | review |
| DU-07 | DU | Tutor que responde con el material del curso | M3 Práctica | review |
| GEN-2812 | DU | Generación rápida, en vivo y retomable; guía por materia | M3 Práctica | review |
| DU-09 | DU | Aprender del estudiante: perfil corregible, fechas, semana y técnicas a su medida | M3 Práctica | review |
| QA-2912 | QA | Recorrido completo con Supabase real en local y correcciones | M4 Seguimiento | review |
| DU-10 | DU | Lector del material: subrayados, notas, flashcards y citas en su página | M3 Práctica | review |
| TEC-2912 | DU | Técnicas de estudio por materia | M3 Práctica | review |
| TEC-2912B | DU | Tapar partes de imágenes y mapas conceptuales | M3 Práctica | review |
| DU-11 | DU | Velocidad y repaso de flashcards sin conexión | M3 Práctica | review |
| DU-12 | DU | Camino al examen: qué toca cada día, reparto del atraso y cierre | M2 Material y plan | review |
| MAT-2912 | DU | Matemática: comprobar resultados y desarrollos sin IA, escribir fórmulas en el celular | M3 Práctica | review |
| OCR-2912 | DU | Subir apuntes en cualquier formato: fotos, escaneos, texto pegado y mensajes claros | M2 Material y plan | review |
| MOV-2912 | DU | Usar la app en iPhone y Safari, letra grande e instalación | M4 Pulido | review |
| AUD-01 | DU | Repasar escuchando en camino: modo bolsillo, pausa en iPhone, voz natural y sin conexión | M4 Pulido | review |

## Trabajo en paralelo (desde 2026-12-14)

| Hilo del proyecto | Unidades | Depende de |
|---|---|---|
| Construir la app de estudio (integrador) | Plan, design docs, revisión de encaje de los PRs, guía de prueba con Supabase real | — |
| Subir y procesar material de estudio | FU-03, DU-01 | FU-02 |
| Generar flashcards y ejercicios con IA | FU-04, DU-02, DU-03, DU-05 | FU-03 (tablas `courses`, `chunks`, `topics`) |
| Diseñar las pantallas de estudio | UI de DU-01 a DU-06 (design system) | API de `design_docs/api_contracts.md` |

Orden de fusión: FU-03 primero (crea las tablas de las que dependen los demás); luego IA y pantallas. Cada migración nueva lleva un timestamp posterior a la última de `main`.
