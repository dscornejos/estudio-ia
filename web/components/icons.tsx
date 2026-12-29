const PATHS = {
  material: "M4 6.5A1.5 1.5 0 0 1 5.5 5H10l2 2.5h6.5A1.5 1.5 0 0 1 20 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z",
  subrayados: "M13.5 5l5.5 5.5-6.5 6.5H8.5L7 15.5v-4zM8.5 17l-2 2H4l3-3M13 20h7",
  plan: "M5 6h.01M9 6h10M5 12h.01M9 12h10M5 18h.01M9 18h6",
  flashcards: "M7 8h11.5A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 6 17.5V9.5A1.5 1.5 0 0 1 7.5 8zM4 15V6.5A1.5 1.5 0 0 1 5.5 5H16",
  progreso: "M5 19v-5M10 19V9M15 19v-8M20 19V5",
  simulacro: "M12 8v4.5l3 1.5M9.5 3h5M12 20.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z",
  ejercicios: "M14.5 5.5l4 4M5 19l1-4.5L16 4.5a1.4 1.4 0 0 1 2 0L19.5 6a1.4 1.4 0 0 1 0 2L9.5 18z",
  tutor: "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  perfil: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 2v3M12 19v3M2 12h3M19 12h3",
  tecnicas: "M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z",
  mas: "M6 12h.01M12 12h.01M18 12h.01",
  cursos: "M6 4h11.5A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5H6zM9 4v16M12 8.5h4",
  cuenta: "M12 12a3.75 3.75 0 1 0 0-7.5A3.75 3.75 0 0 0 12 12zM5 20c.6-3.2 3.4-5 7-5s6.4 1.8 7 5",
  atras: "M14.5 6l-6 6 6 6",
  subir: "M12 15.5V5M7.5 9L12 4.5 16.5 9M5 15.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-2.5",
  enviar: "M12 19V5M6 11l6-6 6 6",
  ok: "M5 12.5l4.5 4.5L19 7.5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const dots = name === "mas";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={dots ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="shrink-0">
      <path d={PATHS[name]} />
    </svg>
  );
}
