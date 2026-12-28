/** API pública del núcleo de estudio. Ver README.md de esta carpeta. */
export type { SourcePage, MaterialKind, StudyItem, ItemSource, ItemType, DiscardedItem } from "./types";
export { METHODOLOGIES, DOMAINS, chooseMethodology, type Methodology, type Domain } from "./methodology";
export {
  classifyMaterial,
  generateItems,
  StudyInputError,
  LIMITS,
  type StudyPlan,
  type GenerationResult,
} from "./pipeline";
export { generateExercises, generateMock, type MockResult, type MockBlueprint } from "./practice";
