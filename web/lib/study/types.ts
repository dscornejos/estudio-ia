/** Tipos del dominio de estudio. La fuente real (Supabase) llegará con los hilos de ingesta y generación. */

export type Course = {
  id: string;
  name: string;
  subject: string;
  methodology: string;
  dueCards: number;
  materialCount: number;
};

export type MaterialKind = "notas" | "libro" | "silabo" | "examen";
export type MaterialStatus = "listo" | "procesando" | "sin_texto" | "cifrado" | "muy_grande";

export type Material = {
  id: string;
  courseId: string;
  name: string;
  kind: MaterialKind;
  status: MaterialStatus;
  pages: number | null;
};

/** Cita verificable: de qué archivo y página sale un contenido generado. */
export type Citation = { materialId: string; materialName: string; page: number };

export type Flashcard = {
  id: string;
  courseId: string;
  front: string;
  back: string;
  topic: string;
  source: Citation;
};

export type Grade = "again" | "hard" | "good" | "easy";

export type Question = {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  source: Citation;
};

export type Exercise = {
  id: string;
  courseId: string;
  topic: string;
  statement: string;
  hint: string;
  steps: string[];
  answer: string;
  source: Citation;
};

export type Mock = {
  id: string;
  courseId: string;
  title: string;
  minutes: number;
  questions: Question[];
};
