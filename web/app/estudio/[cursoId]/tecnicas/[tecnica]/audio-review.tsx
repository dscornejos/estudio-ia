"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function AudioReview({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
