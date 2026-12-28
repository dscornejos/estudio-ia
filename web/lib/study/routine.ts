/** Rutina de estudio sugerida por tipo de materia: qué hacer en una sesión y en qué orden. Tabla fija, sin IA. */
import { DOMAINS, type Domain } from "./core/methodology";

export type RoutineStep = { title: string; detail: string; tab: "material" | "flashcards" | "ejercicios" | "simulacro" | "progreso"; minutes: number };

const mock = (detail: string): RoutineStep => ({ title: "Una vez por semana, un simulacro", detail, tab: "simulacro", minutes: 40 });

const ROUTINES: Record<Domain, RoutineStep[]> = {
  medicina_salud: [
    { title: "Repasa las tarjetas de hoy", detail: "Responde en voz alta antes de voltear: recuperar el dato es lo que lo fija.", tab: "flashcards", minutes: 15 },
    { title: "Resuelve casos clínicos", detail: "En cada caso di por qué descartas las otras opciones, no solo cuál es la correcta.", tab: "ejercicios", minutes: 20 },
    mock("Con tiempo límite. Después repasa solo los temas donde fallaste."),
  ],
  matematica: [
    { title: "Resuelve problemas sin mirar la solución", detail: "Date al menos 10 minutos por problema; trabarte también enseña. Luego compara paso a paso.", tab: "ejercicios", minutes: 30 },
    { title: "Mezcla tipos de problema", detail: "Alterna temas en la misma sesión: el examen no te dice qué método usar.", tab: "ejercicios", minutes: 15 },
    { title: "Repasa definiciones y teoremas", detail: "Pocas tarjetas, con sus condiciones: cuándo vale y cuándo no.", tab: "flashcards", minutes: 5 },
    mock("Hazlo a mano, con el tiempo del examen real."),
  ],
  ciencias_exactas: [
    { title: "Repasa conceptos, fórmulas y unidades", detail: "Antes de calcular, di qué representa cada símbolo y en qué se mide.", tab: "flashcards", minutes: 10 },
    { title: "Resuelve problemas", detail: "Dibuja la situación, elige la ley y estima el resultado antes de calcular.", tab: "ejercicios", minutes: 30 },
    mock("Revisa si fallaste por el concepto, el planteo o el cálculo."),
  ],
  programacion: [
    { title: "Predice qué hace el código", detail: "Escribe tu respuesta antes de ejecutar nada; luego compruébala en tu computadora.", tab: "ejercicios", minutes: 20 },
    { title: "Reescribe una solución desde cero", detail: "Un día después, sin mirar. Si te trabas, ese es el tema que toca repasar.", tab: "ejercicios", minutes: 15 },
    { title: "Repasa sintaxis y errores comunes", detail: "Pocas tarjetas cada día bastan.", tab: "flashcards", minutes: 5 },
  ],
  idiomas: [
    { title: "Repasa tarjetas todos los días", detail: "Mejor 15 minutos diarios que dos horas el domingo. Di la frase completa en voz alta.", tab: "flashcards", minutes: 15 },
    { title: "Completa huecos y traduce", detail: "Primero sin pistas. Anota las estructuras que se te repiten como error.", tab: "ejercicios", minutes: 15 },
    { title: "Lee algo corto de tu material", detail: "Busca en contexto las palabras que repasaste.", tab: "material", minutes: 10 },
  ],
  derecho_humanidades: [
    { title: "Explica un tema con tus palabras", detail: "Como si se lo contaras a alguien que no lo conoce. Donde te trabes, vuelve al material.", tab: "material", minutes: 15 },
    { title: "Responde preguntas abiertas y casos", detail: "Escribe tu argumento completo y compáralo con la respuesta modelo.", tab: "ejercicios", minutes: 25 },
    { title: "Repasa conceptos y diferencias", detail: "Fíjate en qué distingue una figura, un autor o un período de otro.", tab: "flashcards", minutes: 10 },
    mock("Practica también ordenar tus ideas con el tiempo contado."),
  ],
  economia_negocios: [
    { title: "Resuelve un problema con datos", detail: "Termina siempre con una frase: qué significa el resultado y qué decidirías.", tab: "ejercicios", minutes: 25 },
    { title: "Repasa indicadores y relaciones", detail: "Di qué pasa si la variable sube o baja, no solo la fórmula.", tab: "flashcards", minutes: 10 },
    mock("Revisa tanto el cálculo como la interpretación."),
  ],
  general: [
    { title: "Repasa las tarjetas de hoy", detail: "Intenta recordar antes de voltear, aunque te equivoques.", tab: "flashcards", minutes: 15 },
    { title: "Practica con preguntas", detail: "Mezcla temas y revisa la cita del material cuando falles.", tab: "ejercicios", minutes: 15 },
    mock("Te muestra qué temas necesitan más tiempo."),
  ],
};

export function studyRoutine(domain: string): RoutineStep[] {
  return ROUTINES[(DOMAINS as readonly string[]).includes(domain) ? (domain as Domain) : "general"];
}
