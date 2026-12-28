"use client";

import { useEffect } from "react";

/** Oculta cabecera, menú y barra (data-chrome en globals.css) mientras on sea verdadero. */
export function useFocusChrome(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.dataset.focus = "on";
    return () => void delete root.dataset.focus;
  }, [on]);
}
