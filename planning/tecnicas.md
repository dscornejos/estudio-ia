---
type: Plan
title: Plan — técnicas de estudio por materia
description: Qué técnicas ofrece cada curso, por qué se eligieron y qué se dejó fuera.
tags: [proyecto, plan, tecnicas]
status: draft
generated: { by: claude-code/opus-5.6, at: 2026-12-29T04:10:00Z }
---

# Plan — técnicas de estudio por materia

Pedido de Diego (2026-12-28): ampliar las opciones y técnicas de estudio. Criterio: pocas y completas, siempre con el
material propio y su cita, y sin gastar la cuota de la IA (unas 20 peticiones al día en el nivel gratuito).

| Técnica | Entrena | Usa | IA |
|---|---|---|---|
| Recuerdo libre | Evocar sin pistas | Tarjetas del tema | No |
| Sesión mixta | Reconocer qué método toca | Ejercicios de 2 o más temas | No |
| Ejemplos que se borran | Procedimientos | Problemas con solución por pasos | No |
| Caso por etapas | Decidir con datos incompletos | Casos clínicos | No |
| Completar frases | Términos y cifras | Citas literales de las tarjetas | No |
| Repaso exprés | Lo más flojo antes del examen | Errores pendientes y tarjetas | No |
| Repaso por audio | Evocar en voz alta | Tarjetas, con la voz del navegador | No |
| Tapar partes de una imagen | Reconocer y nombrar en una figura | Foto, imagen o página de un PDF del estudiante | No |
| Mapa conceptual | Relacionar conceptos | Relaciones que escribe el estudiante; sugiere sus tarjetas y la ficha | No |
| Ficha del tema | Organizar y comparar | Páginas del tema | 1 llamada por tema; queda guardada |

## Decisiones

- El catálogo vive en `web/lib/study/techniques.ts`: `fit` ordena por materia y `needs` dice qué material hace falta.
- Una técnica no mueve el calendario de flashcards. Las respuestas a ejercicios sí van a `practice_answers`; cada sesión, a `technique_sessions`.
- Las preguntas de un simulacro solo aparecen si ya se respondieron.
- Ficha: cada línea cita una frase literal; la que no se encuentra se descarta, igual que una fecha que no está en la página citada. Con menos de 3 apuntes no hay ficha.
- Recuerdo libre compara palabras, no significado: la persona corrige la marca.

### Imágenes y mapas (2026-12-29)

- La lámina se recorta y reduce en el navegador (JPEG de hasta 3 MB) y se guarda aparte: practicar no abre el PDF. Cuenta para el espacio de la cuenta y se borra con el archivo de origen.
- En un PDF con texto, los rótulos se encuentran por la posición del texto, no con IA. En fotos y escaneos se tapan a mano.
- Un recuadro con nombre se corrige solo; sin nombre, la persona se califica. Vuelve primero lo nuevo y lo fallado, 20 por ronda.
- El mapa se escribe como relaciones («corazón», «bombea», «sangre») y se dibuja solo: sirve en el celular y con teclado. Se puede arrastrar.
- Para reconstruirlo se borran unos pocos conceptos, la mitad o casi todos; el más conectado queda a la vista.
- No se recomiendan solas en «Cómo aprendes»: dependen de algo que el estudiante tiene que crear antes.

## Fuera de alcance

Encontrar con IA las partes de una foto y proponer mapas con IA: gastarían la cuota diaria. Van como propuesta.

## Sin verificar

Calidad de la ficha con el modelo real, voces de un teléfono físico y lector de pantalla. Láminas y mapas: dibujar en un teléfono físico, fotos HEIC y PDF escaneados reales.
