import { MathText } from "@/components/math-text";

/** Bloques ```código``` y `código` en línea; el resto pasa por MathText. No interpreta HTML. */
export function splitCode(text: string): { kind: "block" | "inline" | "text"; value: string }[] {
  return text
    .split(/(```[\s\S]+?```|`[^`\n]+`)/g)
    .filter((p) => p !== "")
    .map((p) =>
      p.startsWith("```") && p.length > 6
        ? { kind: "block" as const, value: p.slice(3, -3).replace(/^[a-zA-Z+#]*\n/, "").replace(/\n$/, "") }
        : p.startsWith("`") && p.endsWith("`") && p.length > 2
          ? { kind: "inline" as const, value: p.slice(1, -1) }
          : { kind: "text" as const, value: p },
    );
}

/** Enunciados, opciones y soluciones: fórmulas, código y saltos de línea (los casos clínicos los usan). */
export function RichText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-line break-words">
      {splitCode(text).map((p, i) =>
        p.kind === "block" ? (
          <code key={i} className="my-2 block overflow-x-auto whitespace-pre rounded-md bg-zinc-100 p-3 text-sm dark:bg-zinc-800">{p.value}</code>
        ) : p.kind === "inline" ? (
          <code key={i} className="rounded bg-zinc-100 px-1 text-[0.9em] dark:bg-zinc-800">{p.value}</code>
        ) : (
          <MathText key={i} text={p.value} />
        ),
      )}
    </span>
  );
}
