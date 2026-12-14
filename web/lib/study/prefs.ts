/** Preferencias de estudio de la persona. Se guardan en su navegador (sin datos personales en el servidor). */
export type StudyPrefs = {
  /** Tarjetas por sesión de repaso; 0 = todas las de hoy. */
  sessionSize: 0 | 10 | 20 | 50;
  /** Mostrar la fuente (archivo y página) al ver la respuesta. */
  showSource: boolean;
  /** Letra más grande en las tarjetas. */
  largeText: boolean;
};

export const DEFAULT_PREFS: StudyPrefs = { sessionSize: 20, showSource: true, largeText: false };
export const PREFS_KEY = "estudiora:prefs:v1";
const SIZES = [0, 10, 20, 50];

/** Lee preferencias guardadas; cualquier valor raro vuelve al valor por defecto. */
export function parsePrefs(raw: string | null): StudyPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<StudyPrefs> | null;
    return {
      sessionSize: SIZES.includes(v?.sessionSize as number) ? (v!.sessionSize as StudyPrefs["sessionSize"]) : DEFAULT_PREFS.sessionSize,
      showSource: typeof v?.showSource === "boolean" ? v.showSource : DEFAULT_PREFS.showSource,
      largeText: typeof v?.largeText === "boolean" ? v.largeText : DEFAULT_PREFS.largeText,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}
