/** Rayos por día y tamaño del lienzo. */
const RAYS = 12;
const W = 700;
const H = 300;

/** Ruido fijo entre 0 y 1: la misma cortina en el servidor y en el navegador. */
const noise = (n: number) => {
  const x = Math.sin(n * 91.7 + 3.1) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * La aurora de la semana. Cada valor (0 a 1) enciende la cortina de un día: cuanto más se estudió, más
 * alta. Los días en blanco dejan solo un resplandor en el horizonte. Es decorativa: quien la use debe
 * dar el dato también en texto.
 */
export function Aurora({ values, id, className = "" }: { values: number[]; id: string; className?: string }) {
  const col = W / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e0437e" stopOpacity="0" />
          <stop offset="0.22" stopColor="#d34d92" stopOpacity="0.42" />
          <stop offset="0.5" stopColor="#2fb7a6" stopOpacity="0.62" />
          <stop offset="0.86" stopColor="#55f0ae" stopOpacity="0.95" />
          <stop offset="1" stopColor="#55f0ae" stopOpacity="0" />
        </linearGradient>
      </defs>
      {values.map((v, day) =>
        Array.from({ length: RAYS }, (_, r) => {
          const n = day * RAYS + r;
          const at = (r + 0.5) / RAYS;
          const x = day * col + at * col;
          const swell = 0.55 + 0.45 * Math.sin(at * Math.PI);
          const height = v > 0 ? (0.3 + 0.7 * v) * swell * (0.78 + 0.22 * noise(n)) * (H - 46) : 9;
          const base = H - 16 - 11 * Math.sin((x / W) * Math.PI * 2.6 + 0.6);
          const width = (col / RAYS) * (0.9 + noise(n + 400) * 0.9);
          return (
            <rect
              key={n}
              x={x - width / 2}
              y={base - height}
              width={width}
              height={height}
              fill={`url(#${id})`}
              opacity={v > 0 ? 0.5 + 0.5 * noise(n + 900) : 0.3}
              className="animate-ray origin-bottom [transform-box:fill-box]"
              style={{ animationDelay: `${n * 7}ms` }}
            />
          );
        }),
      )}
    </svg>
  );
}
