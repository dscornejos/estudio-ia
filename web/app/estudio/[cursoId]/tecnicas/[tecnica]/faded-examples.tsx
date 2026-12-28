"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function FadedExamples({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
