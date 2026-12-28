"use client";

import type { TechniqueProps } from "@/components/techniques/session";

export function TopicSheet({ items }: TechniqueProps) {
  return <p>{items.length}</p>;
}
