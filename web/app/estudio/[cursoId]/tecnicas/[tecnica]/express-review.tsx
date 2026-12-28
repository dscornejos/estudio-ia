"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function ExpressReview({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
