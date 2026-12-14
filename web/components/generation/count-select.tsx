/** Cantidad a generar. */
export function CountSelect({ value, options, disabled, onChange, label = "Cantidad" }: { value: number; options: number[]; disabled: boolean; onChange: (n: number) => void; label?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} className="rounded-md border border-zinc-400 px-2 py-2 dark:bg-zinc-900">
        {options.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
