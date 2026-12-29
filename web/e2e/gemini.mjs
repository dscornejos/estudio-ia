/**
 * Gemini de mentira para las pruebas de recorrido: contesta con frases sacadas del material que recibe, así
 * que las citas son verdaderas y la app las acepta. No sale a internet. Lo arranca e2e/run.mjs.
 */
import http from "node:http";

/** Páginas del material dentro del prompt: la primera línea de cada una es su título. */
function pagesOf(text) {
  return [...text.matchAll(/<pagina doc="(\w+)" n="(\d+)" tipo="\w+">\n([\s\S]*?)\n<\/pagina>/g)].map(([, doc, n, body]) => {
    const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
    const sentences = lines.slice(1).join(" ").split(/(?<=\.)\s+/).filter((s) => s.split(" ").length >= 6 && s.length < 280);
    return { doc, page: Number(n), topic: (lines[0] ?? "").slice(0, 45), sentences };
  }).filter((p) => p.sentences.length > 0);
}

/** Frases alternando páginas, para que haya de todos los temas. */
function sentences(pages, max) {
  const out = [];
  for (let i = 0; out.length < max && pages.some((p) => p.sentences[i]); i++) {
    for (const p of pages) if (p.sentences[i] && out.length < max) out.push({ ...p, text: p.sentences[i] });
  }
  return out;
}
const split = (s) => {
  const words = s.replace(/\.$/, "").split(" ");
  const at = Math.min(4, words.length - 3);
  return [words.slice(0, at).join(" "), words.slice(at).join(" ")];
};
const cite = (s) => ({ doc: s.doc, page: s.page, quote: s.text.split(" ").slice(0, 20).join(" ") });

function answer(request) {
  const props = request.generationConfig.responseJsonSchema.properties;
  if (props.paginas) {
    const images = request.contents.flatMap((c) => c.parts).filter((p) => p.inlineData);
    return { paginas: images.map((_, i) => ({ n: i + 1, estado: "leida", texto: "La adenosina bloquea el nodo auriculoventricular durante pocos segundos." })) };
  }
  const contents = Array.isArray(request.contents) ? request.contents : [request.contents];
  const text = contents.flatMap((c) => c.parts?.map((p) => p.text ?? "") ?? [String(c)]).join("\n");
  const pages = pagesOf(text);
  const topics = [...new Set(pages.map((p) => p.topic))];

  if (props.domain && props.subject) {
    return { subject: "Fisiología cardiovascular", domain: "medicina_salud", level: "universitario", language: "es", confidence: 0.93, rationale: "El material explica mecanismos y pide relacionarlos.", topics: topics.slice(0, 8), focus: ["mecanismo", "valores normales"] };
  }
  if (props.question_count) {
    return { question_count: 6, mcq_percent: 100, open_percent: 0, exercise_percent: 0, options_per_question: 4, time_limit_min: 30, difficulty: 2, topics: topics.slice(0, 5).map((name) => ({ name, weight: 20 })), style_notes: "Preguntas breves." };
  }
  if (props.blocks) {
    const asked = (text.match(/<mensaje>\n([\s\S]*?)\n<\/mensaje>/)?.[1] ?? "").toLowerCase().split(/\P{L}+/u).filter((w) => w.length > 4);
    const best = sentences(pages, 200).map((s) => ({ s, hits: asked.filter((w) => s.text.toLowerCase().includes(w)).length })).sort((a, b) => b.hits - a.hits)[0];
    if (!best?.hits) return { status: "no_esta", blocks: [], gaps: [], missing: "No aparece en tu material.", question: "", followups: [], card: null };
    const [front, back] = split(best.s.text);
    return { status: "respondida", blocks: [{ text: best.s.text, cites: [cite(best.s)] }], gaps: [], missing: "", question: "¿Podrías explicarlo con un ejemplo?", followups: [], card: { front: `¿Cómo sigue «${front}…»?`, back, cite: cite(best.s) } };
  }
  const item = props.items.items.properties;
  const all = sentences(pages, 100);
  if (!item.type) {
    return { items: all.slice(0, 12).map((s, i) => ({ front: `¿Cómo sigue «${split(s.text)[0]}…»?`, back: split(s.text)[1], format: item.format.enum[i % item.format.enum.length], topic: s.topic, ...cite(s) })) };
  }
  return {
    items: all.slice(0, 12).map((s, i) => {
      const back = split(s.text)[1].slice(0, 140);
      const options = [...new Set([back, ...[1, 2, 3].map((k) => split(all[(i + k) % all.length].text)[1].slice(0, 140))])];
      return { type: "mcq", format: "caso_clinico", origin: "inspirado", front: `¿Cómo se completa «${split(s.text)[0]}…»?`, back, options, option_notes: options.map((o) => (o === back ? "Es lo que dice el material." : "Es de otra idea.")), solution_steps: [], topic: s.topic, difficulty: 2, ...cite(s) };
    }),
  };
}

http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", async () => {
    let out;
    try {
      out = JSON.stringify(answer(JSON.parse(body)));
    } catch (e) {
      console.error(e);
      return res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: 500, message: "petición que el Gemini de mentira no entiende" } }));
    }
    const part = (text, last) => ({ modelVersion: "gemini-3.5-flash", candidates: [{ content: { role: "model", parts: [{ text }] }, ...(last ? { finishReason: "STOP" } : {}) }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 } });
    if (!req.url.includes("stream")) return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(part(out, true)));
    res.writeHead(200, { "content-type": "text/event-stream" });
    const half = Math.ceil(out.length / 2);
    for (const [text, last] of [[out.slice(0, half), false], [out.slice(half), true]]) res.write(`data: ${JSON.stringify(part(text, last))}\n\n`);
    res.end();
  });
}).listen(Number(process.env.E2E_GEMINI_PORT), "127.0.0.1", () => console.log("listo"));
