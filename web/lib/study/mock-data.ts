import type { StudyRepository } from "./repository";
import type { Citation, Course, Exercise, Flashcard, Material, Mock } from "./types";

const cite = (materialId: string, materialName: string, page: number): Citation => ({
  materialId,
  materialName,
  page,
});

const courses: Course[] = [
  { id: "fisio", name: "Fisiología cardiovascular", subject: "Medicina", methodology: "Recuerdo activo + repetición espaciada", dueCards: 4, materialCount: 4 },
  { id: "calc", name: "Cálculo II", subject: "Matemática", methodology: "Práctica intercalada de problemas", dueCards: 0, materialCount: 0 },
];

const materials: Material[] = [
  { id: "m1", courseId: "fisio", name: "Guyton – Fisiología médica.pdf", kind: "libro", status: "listo", pages: 1168 },
  { id: "m2", courseId: "fisio", name: "Apuntes clase 3.pdf", kind: "notas", status: "listo", pages: 14 },
  { id: "m3", courseId: "fisio", name: "Examen parcial 2024.pdf", kind: "examen", status: "procesando", pages: null },
  { id: "m4", courseId: "fisio", name: "Sílabo 2026.pdf", kind: "silabo", status: "cifrado", pages: null },
];

const guyton = "Guyton – Fisiología médica.pdf";
const apuntes = "Apuntes clase 3.pdf";

const cards: Flashcard[] = [
  { id: "c1", courseId: "fisio", topic: "Ciclo cardíaco", front: "¿Qué ocurre durante la contracción isovolumétrica?", back: "Los ventrículos se contraen con todas las válvulas cerradas: sube la presión sin cambio de volumen.", source: cite("m1", guyton, 109) },
  { id: "c2", courseId: "fisio", topic: "Gasto cardíaco", front: "¿Cómo se calcula el gasto cardíaco?", back: "Gasto cardíaco = frecuencia cardíaca × volumen sistólico.", source: cite("m2", apuntes, 4) },
  { id: "c3", courseId: "fisio", topic: "Ley de Frank-Starling", front: "Enuncia la ley de Frank-Starling.", back: "A mayor llenado diastólico (precarga), mayor fuerza de contracción, dentro de límites fisiológicos.", source: cite("m1", guyton, 112) },
  { id: "c4", courseId: "fisio", topic: "Presión arterial", front: "¿Qué determina la presión de pulso?", back: "Principalmente el volumen sistólico y la distensibilidad arterial.", source: cite("m1", guyton, 168) },
];

const exercises: Exercise[] = [
  {
    id: "e1", courseId: "fisio", topic: "Gasto cardíaco",
    statement: "Un paciente tiene frecuencia cardíaca de 75 lpm y volumen sistólico de 70 mL. Calcula su gasto cardíaco en L/min.",
    hint: "Multiplica frecuencia por volumen sistólico y convierte mL a L.",
    steps: ["GC = FC × VS", "GC = 75 × 70 mL = 5250 mL/min", "5250 mL/min = 5,25 L/min"],
    answer: "5,25 L/min", source: cite("m2", apuntes, 4),
  },
  {
    id: "e2", courseId: "fisio", topic: "Presión arterial",
    statement: "Si la presión sistólica es 120 mmHg y la diastólica 80 mmHg, ¿cuál es la presión de pulso y la presión arterial media aproximada?",
    hint: "PAM ≈ diastólica + un tercio de la presión de pulso.",
    steps: ["Presión de pulso = 120 − 80 = 40 mmHg", "PAM ≈ 80 + 40/3 ≈ 93 mmHg"],
    answer: "Pulso 40 mmHg; PAM ≈ 93 mmHg", source: cite("m1", guyton, 170),
  },
];

const mock: Mock = {
  id: "s1", courseId: "fisio", title: "Simulacro: ciclo cardíaco y gasto", minutes: 10,
  questions: [
    { id: "q1", prompt: "¿Qué válvulas están cerradas en la contracción isovolumétrica?", options: ["Solo las auriculoventriculares", "Solo las semilunares", "Todas", "Ninguna"], correct: 2, explanation: "Sube la presión sin cambio de volumen porque ninguna válvula está abierta.", source: cite("m1", guyton, 109) },
    { id: "q2", prompt: "Con FC 60 lpm y VS 80 mL, ¿cuál es el gasto cardíaco?", options: ["3,6 L/min", "4,8 L/min", "5,2 L/min", "6,0 L/min"], correct: 1, explanation: "60 × 80 = 4800 mL/min = 4,8 L/min.", source: cite("m2", apuntes, 4) },
    { id: "q3", prompt: "Según Frank-Starling, un mayor llenado diastólico produce:", options: ["Menor contractilidad", "Mayor fuerza de contracción", "Menor volumen sistólico", "Sin cambio"], correct: 1, explanation: "La mayor precarga estira la fibra y aumenta la fuerza de contracción.", source: cite("m1", guyton, 112) },
  ],
};

/** Datos simulados. Sustituir por la implementación real cuando existan ingesta y generación. */
export const mockRepository: StudyRepository = {
  async listCourses() { return courses; },
  async getCourse(id) { return courses.find((c) => c.id === id) ?? null; },
  async listMaterials(courseId) { return materials.filter((m) => m.courseId === courseId); },
  async listDueCards(courseId) { return cards.filter((c) => c.courseId === courseId); },
  async listExercises(courseId) { return exercises.filter((e) => e.courseId === courseId); },
  async getMock(courseId) { return mock.courseId === courseId ? mock : null; },
};

export const repo: StudyRepository = mockRepository;
