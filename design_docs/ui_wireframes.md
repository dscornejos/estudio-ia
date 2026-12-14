---
type: Design Doc
title: Wireframes y flujos — Estudio IA
description: Navegación, pantallas clave, flujos y estados vacíos y de error de la app de estudio.
tags: [diseño, ui]
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:00:00Z }
---

# Wireframes y flujos

## Navegación

Inicio (mis cursos) → Curso → pestañas **Material · Plan · Flashcards · Simulacros · Ejercicios · Progreso**. Cuenta y privacidad en el menú de usuario.

## Pantallas clave

| Pantalla | Contenido | Estado vacío | Estados de error |
|---|---|---|---|
| Mis cursos | Tarjetas de curso con próximos repasos | "Aún no tienes cursos" + botón crear | Sin conexión: reintento |
| Material | Lista de archivos con tipo, estado y páginas; botón subir; ver texto extraído | "Sube tus notas, libro, sílabo o un examen pasado" | Archivo cifrado, muy grande, sin texto, en cuarentena: mensaje y acción |
| Plan | Materia detectada, técnicas con su porqué, frecuencia semanal; editable | "Sube material para que te propongamos un plan" | Generación fallida: reintentar |
| Flashcards | Repaso: frente → mostrar → calificar (Otra vez / Difícil / Bien / Fácil); enlace a la página fuente | "No tienes tarjetas para hoy" + generar más | Tope de uso alcanzado: cuándo se renueva |
| Simulacro | Configuración, cronómetro, preguntas, envío, corrección con cita | "Sube un examen pasado para imitar su formato" (o usar sílabo) | Tiempo agotado: se envía lo respondido |
| Ejercicios | Enunciado, pista, solución paso a paso, fórmulas renderizadas | "Genera ejercicios de un tema" | — |
| Progreso | Dominio por tema, racha, próximos repasos | "Aún no hay actividad" | — |

## Flujo principal

Crear curso → subir material → (procesando, con progreso) → plan propuesto → generar flashcards de un tema → repasar → simulacro → ver progreso.
