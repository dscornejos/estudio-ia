/** API pública del núcleo de estudio. Ver README.md de esta carpeta. */
export type { SourcePage, MaterialKind, StudyItem, ItemSource, ItemType, DiscardedItem } from "./types";
export { METHODOLOGIES, DOMAINS, chooseMethodology, type Methodology, type Domain } from "./methodology";
export {
  classifyMaterial,
  generateItems,
  generateMock,
  StudyInputError,
  LIMITS,
  type StudyPlan,
  type GenerationResult,
  type MockResult,
  type MockBlueprint,
} from "./pipeline";
