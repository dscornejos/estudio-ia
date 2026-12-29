import type { ExtractResult, PageText, SupportedMime } from "../types";
import { decodeText } from "../decode";
import { finish } from "./pages";

const SEGMENT = 3000;

function splitSegments(s: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    let end = Math.min(i + SEGMENT, s.length);
    if (end < s.length) {
      const window = s.slice(i + Math.floor(SEGMENT / 2), end);
      const nl = window.lastIndexOf("\n");
      const sp = window.lastIndexOf(" ");
      const cut = nl >= 0 ? nl : sp;
      if (cut >= 0) end = i + Math.floor(SEGMENT / 2) + cut + 1;
    }
    out.push(s.slice(i, end));
    i = end;
  }
  return out;
}

export function extractText(bytes: Uint8Array, mime: "text/plain" | "text/markdown"): ExtractResult {
  const decoded = decodeText(bytes);
  if (decoded === null) return { ok: false, errorCode: "corrupt" };
  let s = decoded;
  s = s.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const parts = s.includes("\f") ? s.split("\f") : splitSegments(s);
  const pages: PageText[] = parts.map((p, i) => ({ page: i + 1, text: p.trim(), needsOcr: false }));
  return finish(mime as SupportedMime, pages);
}
