import { useState } from 'react';
import { api } from '../api.js';
import { usesLabel, usesText } from '../features/tactical-map/domain/classResources.js';
import AmountStepper from './AmountStepper.jsx';
import SlotExchange from './SlotExchange.jsx';

const BUTTON = 'min-h-9 rounded-sm border border-gold/60 px-3 text-sm text-bone hover:bg-gold/10 disabled:opacity-50';

/**
 * Recursos de clase en la ficha: cuántos quedan, qué los devuelve y «Usar» para
 * jugar sin tablero. Con un combate en marcha se usan desde la mesa.
 */
export default function ClassResources({ char, editable, beforeUse, onUsed }) {
  const [amounts, setAmounts] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const entries = char.class_resources ?? [];
  if (!entries.length && !char.inspiration_die) return null;

  async function use(resource, choice = {}) {
    setBusy(true);
    setNotice('');
    try {
      await beforeUse?.();
      const { healed, total } = await api(`/characters/${char.id}/recursos`, { method: 'POST', body: { resource, amount: 1, ...choice } });
      setNotice(total ? `Tu inspiración suma ${total}.` : healed != null ? `Recuperas ${healed} PG.` : choice.option || choice.slots ? 'Hecho.' : 'Gastado.');
      await onUsed?.();
    } catch (e) {
      setNotice(e.message || 'No se pudo usar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="divide-y divide-bone/10">
        {char.inspiration_die && (
          <li className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="text-sm">Te han inspirado: 1d{char.inspiration_die} para un ataque, prueba o salvación.</span>
            {editable && <button type="button" className={BUTTON} disabled={busy} onClick={() => use('inspiracion-recibida')}>Tirar 1d{char.inspiration_die}</button>}
          </li>
        )}
        {entries.map((entry) => {
          const amount = Math.min(amounts[entry.key] ?? 1, Math.max(1, entry.left));
          return (
            <li key={entry.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              <div className="min-w-[12rem] flex-1">
                <p className="text-sm text-bone">
                  {entry.label} <span className="ml-1 font-mono text-gold" role="img" aria-label={usesText(entry)}>{usesLabel(entry)}</span>
                </p>
                <p className="text-xs text-bone/70">{entry.hint}{entry.unlimited ? '' : ` ${entry.pool ? 'Vuelven' : 'Vuelve'} con un descanso ${entry.rest}.`}</p>
              </div>
              {editable && !entry.recover && (
                <span className="flex items-center gap-2">
                  {entry.pool && entry.left > 0 && (
                    <AmountStepper value={amount} max={entry.left} label={`Cuánto gastar de ${entry.label}`}
                      onChange={(next) => setAmounts((all) => ({ ...all, [entry.key]: next }))} />
                  )}
                  <button type="button" className={BUTTON} disabled={busy || (!entry.unlimited && !entry.left)}
                    aria-label={`Usar ${entry.label}`} onClick={() => use(entry.key, { amount: entry.pool ? amount : 1 })}>{entry.exchange ? 'Metamagia' : 'Usar'}</button>
                </span>
              )}
              {editable && (entry.exchange || (entry.recover && entry.left > 0)) && (
                <div className="w-full"><SlotExchange entry={entry} busy={busy} onUse={(choice) => use(entry.key, choice)} /></div>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-sm text-bone/85">{notice}</p>
    </>
  );
}
