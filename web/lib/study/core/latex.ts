/**
 * El modelo devuelve LaTeX dentro de JSON y a veces no duplica la barra: "\frac" llega como salto de
 * página + "rac", "\times" como tabulador + "imes". Aquí se repone la barra perdida.
 */
const TAB = /\t(?=(?:imes|heta|an|ext|au|riangle|frac|herefore|ilde|op|o)\b|ext\{|frac\{|ilde\{)/g;
const RETURN = /\r(?=(?:ho|ight|angle|m|eal|ightarrow|floor|ceil)\b|ight[)\]}|.]|m\{)/g;
const NEWLINE_IN_MATH = /\n(?=(?:eq|abla|u|e|ot|i|mid|leq|geq|subseteq|exists)\b)/g;
const MATH = /\$\$[^$]+\$\$|\$[^$]+\$/g;

export function repairLatex(text: string): string {
  return text
    .replace(/\f/g, "\\f")
    .replace(/[\b]/g, "\\b")
    .replace(/\v/g, "\\v")
    .replace(TAB, "\\t")
    .replace(RETURN, "\\r")
    .replace(MATH, (m) => m.replace(NEWLINE_IN_MATH, "\\n"));
}
