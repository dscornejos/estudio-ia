/**
 * Texto plano en las codificaciones que se encuentran de verdad: UTF-8, UTF-16 (Bloc de notas de Windows) y
 * Windows-1252 (programas antiguos en español). null si no parece texto. partial: los bytes son el comienzo
 * de un archivo más largo y pueden terminar en medio de un carácter.
 */
export function decodeText(bytes: Uint8Array, partial = false): string | null {
  const read = (label: string, fatal: boolean) => {
    try {
      return new TextDecoder(label, { fatal }).decode(bytes, { stream: partial });
    } catch {
      return null;
    }
  };
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
  if (utf16) return sane(read(utf16, true));
  if (bytes.includes(0)) return null;
  return read("utf-8", true) ?? sane(read("windows-1252", false));
}

/** Un binario leído como texto tiene caracteres de control y casi ninguna letra. */
function sane(s: string | null): string | null {
  if (s === null || /[\x00-\x08\x0e-\x1f\x7f\ufffd]/.test(s)) return null;
  const letters = s.match(/[\p{L}\p{N}\s.,;:()¿?¡!]/gu)?.length ?? 0;
  return letters >= s.length * 0.8 ? s : null;
}
