import { useState } from 'react';
import { useRoom } from '../../../store/socket.js';

const OPTIONS = [
  ['dis', 'Desventaja'],
  [null, 'Normal'],
  ['adv', 'Ventaja'],
];

// Ventaja o desventaja para la próxima tirada de un personaje. La da el DM; en
// solitario, la cuenta que juega. El servidor la aplica, la anuncia y la gasta.
export default function GrantRollDialog({ characters = [], isDm, onClose }) {
  const grantRoll = useRoom((s) => s.grantRoll);
  const grants = useRoom((s) => s.combat?.rollGrants);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = isDm ? 'Conceder ventaja' : 'Ajustar tirada';

  async function choose(characterId, mode) {
    setBusy(true);
    const resp = await grantRoll(characterId, mode);
    setBusy(false);
    setError(resp?.error ?? '');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-md border border-gold/30 bg-night-900 p-4 text-bone shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg tracking-wide text-gold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="px-1 text-bone/60 hover:text-bone">
            ✕
          </button>
        </div>
        <p className="mb-3 text-xs leading-snug text-bone/65">
          Vale para el próximo ataque, prueba o salvación y se anuncia en el chat. Las condiciones, la distancia, la
          ayuda y la furia ya se aplican solas.
        </p>
        {characters.length === 0 && <p className="text-sm text-bone/60">No hay personajes en el tablero.</p>}
        <div className="space-y-3">
          {characters.map((character) => {
            const current = grants?.[character.id]?.mode ?? null;
            return (
              <div key={character.id} role="group" aria-label={character.name}>
                <p className="mb-1 truncate text-sm">{character.name}</p>
                <div className="grid grid-cols-3 gap-1 rounded-sm border border-bone/15 p-1">
                  {OPTIONS.map(([mode, label]) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={current === mode}
                      disabled={busy}
                      onClick={() => choose(character.id, mode)}
                      className={`rounded-sm py-1.5 text-xs ${
                        current === mode ? 'bg-gold/80 text-night-950' : 'text-bone/70 hover:text-bone'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {error && <p className="mt-2 text-xs text-blood">{error}</p>}
      </div>
    </div>
  );
}
