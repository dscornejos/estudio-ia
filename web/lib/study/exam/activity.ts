/** Con qué actividad se hace cada tarea del camino, y qué se dice de ella. Puro y sin IA. */
import type { Recommendation } from "../learner/recommend";
import { isAvailable, TECHNIQUES, techniqueHref, techniquesFor, type TechniqueCounts, type TechniqueId } from "../techniques";
import type { TodayAction } from "../today";
import type { ExamPath, PathTask, PathTopic, Step } from "./path";

export type Activity = { title: string; detail: string; href: string };
export type ActivityContext = {
  courseId: string;
  domain: string | null | undefined;
  recommendations: Recommendation[];
  byTopic?: Map<string, TechniqueCounts>;
  topics: Pick<PathTopic, "id" | "questions" | "sessions">[];
};

/** Mezclan temas o no dejan respuesta: no sirven para trabajar uno en concreto. */
const NOT_SINGLE: TechniqueId[] = ["sesion-mixta", "repaso-expres", "audio"];

const STEP_WHY: Record<Step, string> = {
  nuevo: "Tema nuevo",
  flojo: "Te está costando",
  practica: "Segunda vuelta",
  firme: "Ya lo dominas: un repaso para que no se enfríe",
};

/** La primera vez, la técnica que mejor va con la materia; al volver, ejercicios o la siguiente técnica. */
export function activityFor(task: PathTask, c: ActivityContext): Activity {
  const base = `/estudio/${c.courseId}`;
  if (task.kind === "simulacro") {
    return { title: "Simulacro con tiempo", detail: task.late ? "Quedó pendiente de estos días" : "Te muestra qué falta, con el reloj corriendo", href: `${base}/simulacro` };
  }
  if (task.kind === "expres") return { title: "Repaso exprés", detail: "Tus errores y las tarjetas menos firmes. Nada nuevo", href: techniqueHref(c.courseId, "repaso-expres") };
  const topic = c.topics.find((t) => t.id === task.topicId);
  const counts = c.byTopic?.get(task.topicId);
  const exercises = (topic?.questions ?? 0) > 0;
  const personal = task.step === "flojo" ? c.recommendations.filter((r) => r.topicId !== null).map((r) => TECHNIQUES[r.techniqueId]) : [];
  const fits = [...new Set([...personal, ...techniquesFor(c.domain)])].filter((t) => !t.usesAi && !t.own && !NOT_SINGLE.includes(t.id) && !!counts && isAvailable(t, counts));
  const round = topic?.sessions ?? (task.again ? 1 : 0);
  // Los que hacen falta para darlo por trabajado (exam_state en la base).
  const n = Math.min(3, topic?.questions ?? 0);
  const useExercises = exercises && (fits.length === 0 || round % 2 === 1);
  const technique = useExercises ? null : (fits[Math.floor(round / 2) % Math.max(1, fits.length)] ?? null);
  // Sin el detalle del material por tema: el recuerdo libre solo pide tres tarjetas.
  const id = technique?.id ?? "recuerdo-libre";
  return {
    title: task.name,
    detail: `${STEP_WHY[task.step]}. ${useExercises ? (n === 1 ? "Resuelve su ejercicio" : `Resuelve al menos ${n} ejercicios`) : TECHNIQUES[id].name}`,
    href: useExercises ? `${base}/ejercicios?tema=${task.topicId}` : techniqueHref(c.courseId, id, task.topicId),
  };
}

const daysLeft = (n: number) => (n === 1 ? "Mañana es tu examen." : `Faltan ${n} días para tu examen.`);

/** La portada del día con un examen por delante: el siguiente paso sale del camino. */
export function examToday(action: TodayAction, input: { due: number; examDays: number; courseName: string; path: ExamPath; activity: (t: PathTask) => Activity }): TodayAction {
  const { due, examDays, courseName, path, activity } = input;
  const today = path.days[0];
  const todo = today.tasks.find((t) => !t.done);
  const a = todo && activity(todo);
  const planHref = `/estudio/${action.courseId}/plan`;
  if (today.kind === "examen") {
    return { courseId: action.courseId, title: `Hoy es tu examen de ${courseName}`, why: "Nada nuevo hoy. Si te calma, un repaso corto de lo que menos firme está.", ...(a ? { href: a.href, cta: a.title } : { href: planHref, cta: "Ver mi camino" }) };
  }
  const label = todo && a ? (todo.kind === "tema" ? `Estudia «${todo.name}»` : a.title) : "";
  if (due > 0) return { ...action, why: `${daysLeft(examDays)} ${action.why}`, next: a ? { label, href: a.href } : { label: "Ver tu camino al examen", href: planHref } };
  if (a) return { courseId: action.courseId, title: todo!.kind === "tema" ? `${label}, de ${courseName}` : `${label} de ${courseName}`, why: `${daysLeft(examDays)} ${a.detail}.`, href: a.href, cta: "Empezar", next: { label: "Ver tu camino al examen", href: planHref } };
  return { courseId: action.courseId, title: today.kind === "descanso" ? `Hoy descansas de ${courseName}` : `Listo por hoy con ${courseName}`, why: `${daysLeft(examDays)} ${today.kind === "descanso" ? "Vas con tus repasos al día." : "Ya hiciste lo que tocaba."}`, href: planHref, cta: "Ver mi camino" };
}

/** Lo que falta hoy del camino, como pasos de «Qué te conviene hacer ahora» (tab es relativo al curso). */
export function pathSteps(courseId: string, input: { path: ExamPath; activity: (t: PathTask) => Activity }): { title: string; why: string; tab: string; cta: string }[] {
  return input.path.days[0].tasks.filter((t) => !t.done).map((t) => {
    const a = input.activity(t);
    return { title: t.kind === "tema" ? `Estudia «${t.name}»` : a.title, why: `${a.detail}.`, tab: a.href.replace(`/estudio/${courseId}/`, ""), cta: "Empezar" };
  });
}

/** Cuando hoy manda el repaso de otro curso: lo pendiente del examen queda como segundo paso. */
export function examAside(action: TodayAction, input: { courseName: string; path: ExamPath; activity: (t: PathTask) => Activity }): TodayAction {
  const todo = input.path.days[0].tasks.find((t) => !t.done);
  if (!todo) return action;
  const a = input.activity(todo);
  return { ...action, next: { label: todo.kind === "tema" ? `Estudia «${todo.name}», de ${input.courseName}` : `${a.title} de ${input.courseName}`, href: a.href } };
}
