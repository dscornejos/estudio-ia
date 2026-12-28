"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function GapFill({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
