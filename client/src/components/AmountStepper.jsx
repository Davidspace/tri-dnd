const BUTTON = 'size-9 rounded-sm border border-bone/30 hover:bg-bone/10 disabled:opacity-40';

/** Cantidad entre 1 y `max`, con botones grandes para el móvil. */
export default function AmountStepper({ value, max, onChange, label }) {
  const clamp = (next) => onChange(Math.min(Math.max(1, Math.trunc(Number(next)) || 1), Math.max(1, max)));
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" className={BUTTON} disabled={value <= 1} onClick={() => clamp(value - 1)} aria-label={`${label}: uno menos`}>−</button>
      <input type="number" inputMode="numeric" min="1" max={max} value={value} aria-label={label} onChange={(e) => clamp(e.target.value)}
        className="h-9 w-14 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none rounded-sm border border-bone/30 bg-night-950 text-center font-mono text-bone" />
      <button type="button" className={BUTTON} disabled={value >= max} onClick={() => clamp(value + 1)} aria-label={`${label}: uno más`}>+</button>
    </span>
  );
}
