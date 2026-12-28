"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function StagedCase({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
