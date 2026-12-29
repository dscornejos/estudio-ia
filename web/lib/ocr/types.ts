/** Lectura de páginas que son una imagen: fotos, escaneos, capturas pegadas en Word o PowerPoint. */

/** local: Tesseract en este equipo, sin gastar cuota; lee impresos. ia: el modelo con visión, para letra a mano. */
export type OcrEngine = "local" | "ia";

/** leida: tiene texto fiable. blanco: no hay nada escrito. ilegible: hay algo y no se entendió. */
export type PageReading = { page: number; status: "leida"; text: string } | { page: number; status: "blanco" | "ilegible" };

/** Lo que devuelve el proceso aislado: una lectura (modo texto) o la página dibujada (modo imagen, JPEG en base64). */
export type ChildMode = "texto" | "imagen";
export type ChildPage = PageReading | { page: number; status: "imagen"; jpeg: string };
export type ChildRequest = { filePath: string; pages: number[]; mode: ChildMode };
