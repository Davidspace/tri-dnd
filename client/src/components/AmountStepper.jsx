const BUTTON = 'size-9 rounded-sm border border-bone/30 hover:bg-bone/10 disabled:opacity-40';

/** Cantidad entre `min` y `max`, con botones grandes para el móvil. */
export default function AmountStepper({ value, min = 1, max, onChange, label }) {
  const clamp = (next) => onChange(Math.min(Math.max(min, Math.trunc(Number(next)) || min), Math.max(min, max)));
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" className={BUTTON} disabled={value <= min} onClick={() => clamp(value - 1)} aria-label={`${label}: uno menos`}>−</button>
      <input type="number" inputMode="numeric" min={min} max={max} value={value} aria-label={label} onChange={(e) => clamp(e.target.value)}
        className="h-9 w-14 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none rounded-sm border border-bone/30 bg-night-950 text-center font-mono text-bone" />
      <button type="button" className={BUTTON} disabled={value >= max} onClick={() => clamp(value + 1)} aria-label={`${label}: uno más`}>+</button>
    </span>
  );
}
