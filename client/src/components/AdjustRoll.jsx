import { useState } from 'react';

const OPTIONS = [
  ['dis', 'Desventaja'],
  ['none', 'Normal'],
  ['adv', 'Ventaja'],
];

/**
 * «Ajustar tirada»: ventaja o desventaja que la app no puede deducir. Va
 * plegado porque es la excepción; si hay algo elegido, el rótulo lo dice aunque
 * esté cerrado, para que nadie tire con un ajuste olvidado.
 */
export default function AdjustRoll({ value = 'none', onChange, disabled = false, label = 'Ajustar tirada', className = '' }) {
  const [open, setOpen] = useState(false);
  const chosen = value === 'none' ? null : OPTIONS.find(([mode]) => mode === value)?.[1].toLowerCase();
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`py-1 underline decoration-dotted underline-offset-4 ${chosen ? 'text-gold' : 'text-bone/60 hover:text-bone'}`}
      >
        {label}
        {chosen ? ` · ${chosen}` : ''}
      </button>
      {open && (
        <div role="group" aria-label={label} className="flex gap-1">
          {OPTIONS.map(([mode, name]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={value === mode}
              disabled={disabled}
              onClick={() => {
                onChange(mode);
                setOpen(false);
              }}
              className={`rounded-sm border px-2 py-1 disabled:opacity-40 ${
                value === mode ? 'border-gold/60 bg-gold/10 text-gold' : 'border-bone/20 text-bone/75 hover:border-bone/45'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
