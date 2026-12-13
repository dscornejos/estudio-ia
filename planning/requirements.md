---
type: Requirements
title: Requisitos — Estudio IA
description: Requisitos funcionales y no funcionales de la app de estudio, cada uno explícito, implícito o supuesto.
tags: [proyecto, requisitos]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:45:00Z }
---

# Requisitos

E = explícito (lo pidió Diego) · I = implícito (necesario para que funcione) · S = supuesto (en la cola de pendientes).

## Funcionales

| ID | Requisito (EARS) | Origen | Unidad |
|---|---|---|---|
| R-01 | Cuando el estudiante sube un PDF, imagen o texto a un curso, el sistema extrae el texto (OCR si es imagen o escaneo), lo trocea y lo indexa para búsqueda. | E | FU-03, DU-01 |
| R-02 | El sistema clasifica cada documento como notas, libro, sílabo o examen pasado (editable por el estudiante). | I | DU-01 |
| R-03 | Cuando un curso tiene material, el sistema identifica el tipo de materia y propone un plan de estudio con la metodología adecuada, explicando por qué. | E | DU-02 |
| R-04 | El sistema genera flashcards a partir del material, cada una con cita (documento y página). | E | DU-03 |
| R-05 | El estudiante repasa flashcards con repetición espaciada (programación de la próxima revisión según su respuesta). | E | DU-03 |
| R-06 | El sistema genera simulacros con el formato, tipo de preguntas y temas de los exámenes pasados subidos; los cronometra y los corrige con retroalimentación. | E | DU-04 |
| R-07 | El sistema genera ejercicios tomados o derivados de libros y exámenes, con solución paso a paso y cita. | E | DU-05 |
| R-08 | El sistema muestra el dominio por tema y qué repasar después. | S | DU-06 |
| R-09 | Si el material no respalda una pregunta, el sistema no la genera (cero invención). | I | FU-04 |

## No funcionales

| ID | Requisito | Origen |
|---|---|---|
| RNF-01 | Cada estudiante solo accede a su propio material y resultados (aislamiento por cuenta). | I |
| RNF-02 | El proveedor LLM está detrás de un gateway intercambiable; tope de gasto de tokens por usuario. | I |
| RNF-03 | Interfaz en español, responsive, WCAG 2.2 AA. | S |
| RNF-04 | Sin secretos ni contenido del material en logs o errores. | I |
| RNF-05 | El contenido recuperado del material se trata como dato, nunca como instrucción (defensa contra prompt injection en PDFs). | I |
| RNF-06 | Superficie agéntica (MCP/CLI --json) para operar el ADS, según Contrato ADS extendido. | I |
