import { field } from "@/components/styles";

/** Cantidad a generar. */
export function CountSelect({ value, options, disabled, onChange, label = "Cantidad" }: { value: number; options: number[]; disabled: boolean; onChange: (n: number) => void; label?: string }) {
  return (
    <label className="flex items-center gap-2">
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} className={`${field} w-auto`}>
        {options.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
