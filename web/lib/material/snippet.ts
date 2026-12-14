/**
 * El fragmento llega con los términos entre U+E000 y U+E001; se devuelve en texto plano y en partes
 * `{text, hit}` para resaltar sin HTML (el texto original puede contener cualquier carácter).
 */
export function snippetParts(raw: string): { snippet: string; snippet_parts: { text: string; hit: boolean }[] } {
  const parts: { text: string; hit: boolean }[] = [];
  for (const [i, text] of raw.split(/[\uE000\uE001]/).entries()) if (text) parts.push({ text, hit: i % 2 === 1 });
  return { snippet: parts.map((p) => p.text).join(""), snippet_parts: parts };
}
