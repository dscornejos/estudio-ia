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

/** Esconde la introducción de la técnica (data-intro) mientras se crea o edita algo: ahí ya no ayuda. */
export function useHideIntro(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.dataset.work = "on";
    return () => void delete root.dataset.work;
  }, [on]);
}

/** En pantallas chicas quita cabecera, curso y barra mientras se lee: el lector pone la suya. */
export function useReadingChrome() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reading = "on";
    return () => void delete root.dataset.reading;
  }, []);
}
