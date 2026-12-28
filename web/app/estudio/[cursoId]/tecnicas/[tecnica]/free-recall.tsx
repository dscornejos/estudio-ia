"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function FreeRecall({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
