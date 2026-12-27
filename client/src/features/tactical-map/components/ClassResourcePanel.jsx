import { useState } from 'react';
import AmountStepper from '../../../components/AmountStepper.jsx';
import SlotExchange from '../../../components/SlotExchange.jsx';
import { exchangeReason, optionReason, rageText, resourceTargets, usesText } from '../domain/classResources.js';

const ROW = 'flex w-full items-center justify-between gap-2 rounded-sm border border-bone/20 px-2 py-1.5 text-left text-sm hover:border-gold/60 hover:bg-gold/10 disabled:opacity-60';

/** Elegir cómo se gasta un recurso: qué técnica, cuánto y sobre quién. */
export default function ClassResourcePanel({ entry, context, combatants, characterId, onUse, onClose }) {
  const [amount, setAmount] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const targets = resourceTargets(entry, combatants, characterId);
  const raging = entry.key === 'furia';
  // Los que además se gastan sueltos en rasgos que narra la mesa
  const loose = { ki: ['Puntos de ki', 'golpe aturdidor y técnicas de tu tradición'], hechiceria: ['Puntos de hechicería', 'Metamagia'] }[entry.key];

  async function use(choice) {
    setBusy(true);
    setError('');
    const resp = await onUse(entry.key, choice);
    setBusy(false);
    if (resp?.error) setError(resp.error);
    else onClose();
  }

  return (
    <div role="dialog" aria-label={entry.label}
      className="hud-context hud-panel absolute left-1/2 z-30 w-[21rem] max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-sm border border-gold/50 bg-night-900/95 p-3 text-bone shadow-2xl backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display text-sm tracking-wide text-gold">{entry.label}</p>
          <p className="text-xs text-bone/80">{usesText(entry)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="size-9 text-bone/80 hover:text-bone">✕</button>
      </div>
      <p className="my-2 text-xs leading-snug text-bone/80">{raging ? `${rageText(context.combatant.rageRounds)} Dejarla gasta tu acción adicional.` : entry.hint}</p>
      {error && <p role="alert" className="mb-2 text-sm text-red-200">{error}</p>}

      {raging && <button type="button" disabled={busy} className={ROW} onClick={() => use({ option: 'terminar' })}>Dejar la furia</button>}

      <SlotExchange entry={entry} busy={busy} blocked={exchangeReason(context)} onUse={use} />

      <ul className="space-y-1">
        {entry.options.map((option) => {
          const reason = optionReason(entry, option, context);
          return (
            <li key={option.key}>
              <button type="button" disabled={busy || Boolean(reason)} className={ROW} onClick={() => use({ option: option.key })}>
                <span>
                  {option.label}
                  <span className="block text-xs text-bone/75">{reason ?? option.hint}</span>
                </span>
                {option.points && <span className="shrink-0 font-mono text-xs">{option.points} ki</span>}
              </button>
            </li>
          );
        })}
      </ul>

      {entry.pool && entry.left > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span>{loose ? 'Otro uso' : 'PG que devuelves'}</span>
          <AmountStepper value={amount} max={entry.left} onChange={setAmount} label={loose?.[0] ?? 'Puntos de golpe'} />
          {loose && (
            <button type="button" disabled={busy} className="rounded-sm border border-gold/50 px-3 hover:bg-gold/10" onClick={() => use({ amount })}>Gastar</button>
          )}
          {loose && <p className="w-full text-xs text-bone/75">Para {loose[1]}. El efecto lo resuelve el DM.</p>}
        </div>
      )}

      {entry.target && (
        <ul className="mt-3 space-y-1">
          {targets.length === 0 && <li className="text-sm text-bone/80">No hay nadie de tu grupo en la mesa.</li>}
          {targets.map((target) => (
            <li key={target.id} className="flex gap-1">
              <button type="button" disabled={busy} className={ROW} onClick={() => use({ targetId: target.id, ...(entry.pool && { amount }) })}>
                <span>{target.name}</span>
                {entry.pool && Number.isInteger(target.hp) && <span className="font-mono text-xs">{target.hp}/{target.max} PG</span>}
              </button>
              {entry.key === 'imposicion' && (
                <button type="button" disabled={busy || entry.left < 5} title="Gasta 5 PG de la reserva" onClick={() => use({ targetId: target.id, option: 'purgar' })}
                  aria-label={`Quitar enfermedad o veneno a ${target.name} por 5 PG de reserva`}
                  className="shrink-0 rounded-sm border border-bone/20 px-2 text-xs hover:bg-gold/10 disabled:opacity-60">Purgar (5)</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
