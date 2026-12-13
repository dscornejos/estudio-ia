---
type: Intent
title: Encargo del ADS — Estudio IA
description: Descripción inicial de la app de estudio con IA que lee init-project.
tags: [encargo, init-project]
status: draft
generated: { by: claude-code/web, at: 2026-12-13T15:40:00Z }
---

# Encargo del ADS — Estudio IA

> Redactado por el agente a partir de la idea de Diego. Lo marcado **(supuesto)** es una suposición pendiente de confirmar; está en la cola (`./abm pending list`).

## Qué quiero producir

**Tipo de ADS:** app con IA (web primero, usable desde el móvil vía navegador).
**Descripción:** una app donde el estudiante sube su material (notas, libros, sílabos, exámenes pasados) y la IA le arma lo necesario para estudiar: decide qué metodología conviene según el tipo de materia (p. ej. medicina → repetición espaciada y casos clínicos; matemática → práctica de problemas resueltos y variaciones), genera flashcards, simulacros de examen y ejercicios basados en el material subido, y cita la fuente (documento y página) de cada pregunta.

## Módulos o elementos clave

- **Biblioteca de material:** subir PDF, imágenes de apuntes y texto; extraer texto (OCR si hace falta), trocear e indexar por curso.
- **Perfil de la materia y metodología:** la IA clasifica la materia y propone un plan de estudio con la metodología adecuada (repetición espaciada, práctica deliberada, recuperación activa, intercalado, etc.) y explica por qué.
- **Flashcards:** generadas del material con cita a la fuente; repaso con repetición espaciada.
- **Simulacros (mocks):** exámenes cronometrados al estilo de los exámenes pasados subidos; corrección y retroalimentación.
- **Ejercicios:** problemas tomados o derivados de los libros y exámenes, con solución paso a paso.
- **Progreso:** qué temas domina el estudiante y qué repasar después.

## Usuarios y roles

- Estudiante (rol único al inicio): solo ve su propio material y resultados. **(supuesto)**
- Grupos de estudio o docentes que comparten material: fuera del MVP. **(supuesto)**

## Sistemas existentes e integraciones

- Ninguno. Proveedor LLM detrás de un gateway intercambiable; almacenamiento de archivos; búsqueda vectorial para recuperar pasajes.

## Restricciones

- Presupuesto bajo, uso personal o pequeño grupo al inicio **(supuesto)**.
- Idioma: español primero **(supuesto)**.
- Datos personales: cuentas de estudiantes y su material. Libros con copyright: el material es del propio usuario y no se comparte entre cuentas.
- Lanzamiento en Perú, edad mínima 16, nunca entrenar modelos con lo subido, LLM sin retención de datos **(supuesto, de la spec SDD de cuentas)**.
- "Cero invención": toda pregunta o respuesta generada debe trazarse a un pasaje del material.

## Qué pasa después

1. `init-project` elige perfil y ceremonia y clasifica la metodología por módulo.
2. Te presenta 2–3 opciones de stack con trade-offs: **tú eliges**.
3. Publica el plan (FU/DU por milestone). En modo `turbo` avanza con lo reversible y encola la aprobación.
