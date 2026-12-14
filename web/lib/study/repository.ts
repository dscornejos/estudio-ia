import type { Course, Exercise, Flashcard, Material, Mock } from "./types";

/**
 * Interfaz de datos de las pantallas de estudio. Hoy la implementa `mockRepository`;
 * cuando existan las tablas e IA reales basta con otra implementación.
 */
export interface StudyRepository {
  listCourses(): Promise<Course[]>;
  getCourse(id: string): Promise<Course | null>;
  listMaterials(courseId: string): Promise<Material[]>;
  listDueCards(courseId: string): Promise<Flashcard[]>;
  listExercises(courseId: string): Promise<Exercise[]>;
  getMock(courseId: string): Promise<Mock | null>;
}
