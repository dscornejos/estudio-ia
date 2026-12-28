---
type: Reference
title: Núcleo de estudio con IA (web/lib/study/core)
description: Interfaz de entrada por página, pipeline de clasificación, metodología, flashcards, ejercicios y simulacros con cita verificada.
status: draft
generated: { by: claude-code/opus-5.5, at: 2026-12-14T03:40:00Z }
---

# Núcleo de estudio con IA

Port a TypeScript del prototipo `APP_Builder_MAC/examples/estudio-nucleo-ia`. No toca la base de datos:
recibe páginas y devuelve ítems listos para validar y guardar.

## Entrada: texto por página

```ts
type SourcePage = { sourceId: string; kind: "notes" | "book" | "syllabus" | "past_exam"; page: number; text: string };
```

- `sourceId` es opaco (id de upload o de chunk). Vuelve intacto en `item.source.source_id`, así quien
  persiste resuelve `study_items.source_chunk_id`.
- `page` es la página física 1-indexada. Páginas con < 20 caracteres se tratan como vacías.
- Pasa solo páginas del mismo dueño y curso (aislamiento: lo garantiza quien llama).

## Uso

```ts
import { AnthropicLlm } from "@/lib/llm/anthropic";
import { metered } from "@/lib/llm/metered";
import { SupabaseUsageSink } from "@/lib/llm/usage-store";
import { classifyMaterial, generateExercises, generateMock } from "@/lib/study/core";
import { generateCards } from "@/lib/study/core/cards";

const llm = metered(new AnthropicLlm(), new SupabaseUsageSink(supabase)); // tope mensual + llm_usage
const plan = await classifyMaterial(llm, pages);           // materia, dominio, metodología (tabla)
const cards = await generateCards(llm, pages, plan, { count: 20, existing, save }); // guarda por tandas
const exs = await generateExercises(llm, pages, plan, { count: 10, difficulty: "intermedio" }); // ≤ 20
const mock = await generateMock(llm, pages, plan, { questionCount: 20 });             // ≤ 60
```

## Salida

`StudyItem` = `{ type: flashcard|exercise|mcq|open, format, origin: extraido|inspirado, front, back,
options, solution_steps, source: { source_id, page, quote, page_corrected_from? } }`, más `discarded`
(solo motivo y tipo, sin contenido) y `stats` (páginas sin texto, bloques procesados, omitidos y fallidos).
`generateMock` añade `blueprint` (formato inferido de exámenes pasados o por metodología) y `warnings`
(`sin_examen_pasado`, `menos_preguntas_de_las_pedidas`).

Ejercicios y simulacros (`practice.ts`) piden hasta 12 preguntas por llamada: el gasto depende de la
cantidad pedida, no del tamaño del material. El formato del examen se lee una vez y se reutiliza desde el
`blueprint` anterior mientras no cambien los exámenes. `select.ts` elige las páginas por tema.

## Flashcards (`cards.ts`)

- Ventanas grandes de material (`windows.ts`) y hasta 20 tarjetas por llamada: menos peticiones.
- `save` recibe cada tarjeta validada en cuanto el modelo la escribe, y así se guarda y se muestra.
- `existing` (tarjetas ya creadas) evita repetir y permite retomar un trabajo a medias.
- `card-guides.ts`: formatos y reglas por dominio. `card-quality.ts`: descarta sí/no, respuestas
  larguísimas o que ya están en la pregunta, y repara LaTeX.

## Garantías

- Metodología por tabla determinista (`methodology.ts`); confianza < 0.6 → metodología general.
- Material delimitado en `<pagina>` y etiquetas imitadas neutralizadas; sin herramientas (REQ-036).
- Salida validada con JSON Schema en el proveedor y otra vez con zod.
- Cita literal de 3 a 50 palabras verificada en la página (se corrige si está en otra); ningún campo
  copia > 50 palabras seguidas del material (REQ-032).
- Errores estables (`LlmError.code`, `StudyInputError.code`) sin contenido (REQ-045).

## Modelo

`claude-opus-5-5` por defecto, configurable por rol con `LLM_GENERATION_MODEL` y `LLM_PLANNING_MODEL`
(P-011). Tope mensual por cuenta: `LLM_MONTHLY_TOKEN_CAP`. En tests se usa `FakeLlm` (`lib/llm/fake.ts`).
