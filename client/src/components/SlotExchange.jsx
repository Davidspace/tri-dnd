import { useState } from 'react';
import { recoveredLevels, usesPhrase } from '../features/tactical-map/domain/classResources.js';
import AmountStepper from './AmountStepper.jsx';

const CHIP = 'min-h-10 rounded-sm border border-bone/25 px-2 py-1 text-sm text-bone hover:border-gold/60 hover:bg-gold/10 disabled:opacity-60';

function Chips({ title, choices, describe, busy, blocked, onPick }) {
  const reasons = [...new Set(choices.map(({ reason }) => reason).filter(Boolean))];
  return (
    <fieldset>
      <legend className="text-xs text-bone/80">{title}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <button key={choice.level} type="button" className={CHIP} disabled={busy || Boolean(blocked ?? choice.reason)}
            title={blocked ?? choice.reason ?? undefined} aria-label={describe(choice)} onClick={() => onPick(choice.level)}>
            Nivel {choice.level} <span className="ml-1 text-xs text-gold">{choice.points} {Number(choice.points) === 1 ? 'punto' : 'puntos'}</span>
          </button>
        ))}
      </div>
      {choices.length > 0 && reasons.length > 0 && choices.every(({ reason }) => reason) && <p className="mt-1 text-xs text-bone/75">{reasons[0]}</p>}
    </fieldset>
  );
}

/** Cambiar puntos de hechicería por espacios y al revés. */
function Exchange({ entry, busy, blocked, onUse }) {
  const { create, convert } = entry.exchange;
  return (
    <div className="space-y-2">
      {blocked && <p className="text-xs text-bone/80">{blocked}</p>}
      <Chips title="Crear un espacio gastando puntos" choices={create} busy={busy} blocked={blocked}
        describe={({ level, points }) => `Crear un espacio de nivel ${level} por ${usesPhrase(points)}`}
        onPick={(level) => onUse({ option: 'crear', level })} />
      {convert.length > 0 && (
        <Chips title="Convertir un espacio en puntos" choices={convert.map((each) => ({ ...each, points: `+${each.points}` }))} busy={busy} blocked={blocked}
          describe={({ level, points }) => `Convertir un espacio de nivel ${level} en ${usesPhrase(Number(points))}`}
          onPick={(level) => onUse({ option: 'convertir', level })} />
      )}
    </div>
  );
}

/** Recuperación arcana: qué espacios gastados vuelven, sin pasar del tope. */
function Recovery({ entry, busy, onUse }) {
  const { budget, slots, reason } = entry.recover;
  const [picked, setPicked] = useState({});
  if (reason) return <p className="text-xs text-bone/80">{reason}</p>;
  const valid = Object.fromEntries(slots.map(({ level, used }) => [level, Math.min(used, picked[level] ?? 0)]));
  const total = recoveredLevels(valid);
  return (
    <div className="space-y-1.5 text-sm">
      {slots.map(({ level, used }) => {
        const max = Math.min(used, valid[level] + Math.floor((budget - total) / level));
        return (
          <div key={level} className="flex items-center justify-between gap-2">
            <span>Nivel {level} <span className="text-xs text-bone/75">({used} {used === 1 ? 'gastado' : 'gastados'})</span></span>
            <AmountStepper min={0} value={valid[level]} max={max} label={`Espacios de nivel ${level} que recuperas`}
              onChange={(next) => setPicked({ ...valid, [level]: next })} />
          </div>
        );
      })}
      <button type="button" className={`${CHIP} w-full border-gold/60`} disabled={busy || !total} onClick={() => onUse({ slots: valid })}>
        Recuperar ({total} de {budget} {budget === 1 ? 'nivel' : 'niveles'})
      </button>
    </div>
  );
}

/** Lo que mueve espacios de conjuro, igual en la ficha y en la mesa. */
export default function SlotExchange({ entry, busy = false, blocked = null, onUse }) {
  if (entry.exchange) return <Exchange entry={entry} busy={busy} blocked={blocked} onUse={onUse} />;
  return entry.recover ? <Recovery entry={entry} busy={busy} onUse={onUse} /> : null;
}
