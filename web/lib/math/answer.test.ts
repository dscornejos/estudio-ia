import { describe, expect, it } from "vitest";
import { checkable, checkAnswer, preview } from "./answer";

const v = (expected: string, given: string) => {
  const r = checkAnswer(expected, given);
  return "why" in r && r.why ? `${r.status}:${r.why}` : r.status;
};

describe("checkAnswer: lo equivalente vale", () => {
  it.each([
    ["$\\frac{3}{4}$", "0.75"], ["$\\frac{3}{4}$", "0,75"], ["$\\dfrac34$", "3/4"], ["0.75", "6/8"], ["$-\\frac12$", "-1/2"], ["$x = 3$", "3"], ["3", "x=3"],
    ["$2(x+1)$", "2x+2"], ["$x^2 + 2x + 1$", "(x+1)^2"], ["$\\sin^2 x + \\cos^2 x$", "1"], ["$2\\sin x\\cos x$", "sen(2x)"], ["$\\frac{x}{2}$", "x/2"], ["$\\frac{1}{2x}$", "1/(2x)"],
    ["$\\sqrt{8}$", "2√2"], ["$\\frac{\\sqrt{2}}{2}$", "1/√(2)"], ["$\\sqrt[3]{x}$", "x^(1/3)"], ["$e^{2x}$", "e^(2x)"], ["$\\ln(x^2)$", "2ln|x|"], ["$\\log_2 8$", "3"], ["$|x|$", "|x|"],
    ["$f'(x) = 6x^2 - 4$", "6x²-4"], ["$\\frac{dy}{dx} = 2x$", "2x"], ["$\\frac{x^3}{3} + C$", "x^3/3 + c"], ["$\\frac{(x+1)^2}{2} + C$", "x^2/2 + x + k"], ["$\\int x\\,dx = \\frac{x^2}{2}+C$", "x^2/2+C"],
    ["$x=2$ y $x=-3$", "-3, 2"], ["$x_1 = 2$, $x_2 = -3$", "x=-3; x=2"], ["$x = \\pm 3$", "3 y -3"], ["$x = 2 \\pm \\sqrt{3}$", "2+√3, 2-√3"], ["$\\{2, -3\\}$", "2 y -3"], ["$x = 2$, $y = 3$", "y=3, x=2"], ["$x = 2$, $y = 3$", "2, 3"],
    ["$(2, 3)$", "(2,3)"], ["$P = (2, -3)$", "(2;-3)"], ["$y = 2x + 1$", "2x - y + 1 = 0"], ["$2x + 4y = 6$", "x + 2y = 3"], ["$\\frac{5}{2} = 2.5$", "5/2"],
    ["20 m/s", "72 km/h"], ["$9.8\\ \\text{m/s}^2$", "9.8 m/s²"], ["$9.8\\,\\mathrm{m/s^2}$", "9,8 m/s2"], ["4.9 L/min", "4900 mL/min"], ["$30^\\circ$", "30°"], ["$30^\\circ$", "pi/6"], ["$25\\%$", "0.25"], ["0.25", "25%"], ["10 N", "10 kg·m/s^2"], ["$3\\times10^8$ m/s", "3x10^8 m/s"], ["2 N·m", "2 J"],
    ["$1.5\\ \\mu\\text{m}$", "1.5 µm"], ["1,200", "1200"], ["1200", "1,200"], ["12 000 J", "12 kJ"], ["S/ 1,200", "1200 soles"], ["12 personas", "12"], ["12", "12 personas"], ["$5!$", "120"], ["$2\\pi$", "2π"], ["$mgh$", "m*g*h"], ["$\\frac{1}{2}mv^2$", "m v^2/2"], ["$x^2$", "X^2"], ["$v_f = v_0 + at$", "v0+at"], ["100 kPa", "100 kpa"], ["100 kPa", "100000 Pa"],
    ["$0$", "0"], ["$\\left(\\frac{2}{3}\\right)^{2}$", "4/9"], ["La respuesta es $5$.", "5"], ["$-8$", "(-2)^3"], ["$\\cos^{-1}(x)$", "arccos(x)"], ["$\\theta = 0.5$ rad", "0.5 rad"], ["10 A", "10a"],
    ["$x=2$ y $x=5$", "2,5"], ["$x\\in\\{1,2\\}$", "1,2"], ["$x=1$, $y=2$, $z=3$", "1,2,3"], ["120 mmHg", "120 mmhg"], ["98 kcal", "98 Kcal"], ["37 °C", "37 C"], ["75 lpm", "75"], ["S/ 25 000", "25000"], ["S/ 25,000.50", "25000.50"],
    ["$\\bar{x} = 12.4$", "12.4"], ["$P(A\\cap B) = 0.12$", "0.12"], ["$\\vec{F}=(3,4)$", "(3,4)"], ["$|\\vec{v}| = 5$", "5"], ["$\\binom{5}{2} = 10$", "10"], ["$x = \\frac{-1\\pm\\sqrt{5}}{2}$", "0.618, -1.618"], ["$\\sec^2 x$", "1/cos^2(x)"], ["0.5 M", "0.5 mol/L"],
    ["70 × 72 = 5040 mL/min", "5040 mL/min"], ["70 × 72 = 5040 mL/min", "5.04 L/min"], ["pH = 7.4", "pH 7.4"], ["PAM = 93 mmHg", "pam: 93 mmHg"], ["$x = -4$", "x -4"],
  ])("%s ≡ %s", (a, b) => expect(checkAnswer(a, b).status).toBe("bien"));

  it("acepta otro redondeo y avisa si está cerca", () => {
    expect(v("3.33", "10/3")).toBe("bien:redondeo");
    expect(v("$\\sqrt{2}$", "1.414")).toBe("bien:redondeo");
    expect(v("$\\frac13$", "0.33")).toBe("casi:redondeo");
    expect(v("9.8 m/s^2", "9.9 m/s^2")).toBe("casi:redondeo");
  });
});

describe("checkAnswer: lo distinto no vale, y dice por qué si lo sabe", () => {
  it.each([
    ["5", "-5", "mal:signo"], ["$\\frac{2}{3}$", "3/2", "mal:inverso"], ["1.5 m", "150 m", "mal:decimal"], ["1000", "1001", "mal"], ["10 N", "10", "casi:falta_unidad"], ["10 N", "10 J", "mal:unidad"], ["10 N", "12", "mal"],
    ["$x^2+C$", "x^2", "casi:constante"], ["$2x$", "-2x", "mal:signo"], ["$x^2$", "2x", "mal"], ["$x^2$", "x^2 + t", "mal:letras"], ["$x=2$ y $x=-3$", "2", "casi:faltan"], ["$x=2$ y $x=-3$", "2, 3", "mal"], ["$x=2$", "2, 3", "mal:sobran"],
    ["$(2,3)$", "(3,2)", "mal"], ["$2x+3y=6$", "6", "casi:igualdad"], ["$2x+3y=6$", "2x+3y=5", "mal"], ["$\\sqrt{x^2}$", "x", "mal"], ["$x+y$", "x-y", "mal"], ["$\\sin x$", "cos x", "mal"], ["2", "hola mundo", "ilegible"], ["2", "2+", "ilegible"], ["2", "\\toString(2)", "ilegible"], ["2", "no se", "ilegible"], ["$1.2$", "3,4", "mal"], ["2", "", "ilegible"], ["$x$", "x x (", "ilegible"], ["pH = 7.4", "pH 7.1", "mal"], ["70 × 72 = 5040 mL/min", "5040", "casi:falta_unidad"],
  ])("%s ≠ %s → %s", (a, b, r) => expect(v(a, b)).toBe(r));
});

describe("checkable", () => {
  it.each(["$x > 3$", "Converge", "No", "NaOH", "$[0, 2)$", "$\\begin{pmatrix}1&2\\end{pmatrix}$", "12 m/s hacia el norte", "Porque la función es continua en $x=2$", "$2\\frac{1}{2}$", "2 H2 + O2 -> 2 H2O", "$\\frac{1}{0}$", "", "Bajo, por caída de la precarga", "10 a 20", "5-HT", "x = 2 si y > 0", "El 5"])("no corrige %s", (s) => expect(checkable(s)).toBe(false));
  it.each(["$x=3$", "4.9 L/min", "$\\frac{x^2}{2}+C$", "$2x+3y=6$", "36 000 J", "$x_1=1$ y $x_2=2$"])("corrige %s", (s) => expect(checkable(s)).toBe(true));
  it("no se cuelga con entradas raras", () => {
    for (const s of ["(".repeat(390), "2^".repeat(190) + "2", "9!!!!!!!", "sin ".repeat(90), "|".repeat(100), "{,}".repeat(60), "-".repeat(399)]) expect(() => [checkAnswer("$x$", s), preview(s)]).not.toThrow();
  });
});

describe("preview", () => {
  it.each([["1/2x", "\\frac{1}{2}\\,x"], ["x^2+1", "x^{2}+1"], ["sqrt(x+1)", "\\sqrt{x+1}"], ["9.8 m/s2", "9.8\\ \\text{m/s²}"], ["x=±3", "x=\\pm 3"], ["2, -3", "2,\\; -3"], ["(1,2)", "\\left(1,\\; 2\\right)"], ["sen 2x", "\\operatorname{sen}\\left(2\\,x\\right)"], ["2^", null], ["uso la ley", null], ["\\constructor 2", null], ["2*3", "2\\cdot 3"]])("%s", (a, b) => expect(preview(a)).toBe(b));
});
