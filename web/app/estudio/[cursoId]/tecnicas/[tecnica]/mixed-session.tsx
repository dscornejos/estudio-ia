"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function MixedSession({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
