import { useEffect, useState } from 'react';
import { offTurnAction } from '../domain/offTurn.js';

/** Quién actúa fuera de su turno y contra quién. No tapa ni bloquea la mesa. */
export default function OffTurnNotice({ visuals, combatants, tokens, ownCharacterId, onFocus }) {
  const [notice, setNotice] = useState(null);
  const latest = visuals.findLast((visual) => visual.from?.characterId !== ownCharacterId || ownCharacterId == null
    ? offTurnAction(visual, { combatants, tokens }) : false);
  useEffect(() => {
    if (latest) setNotice(offTurnAction(latest, { combatants, tokens }));
  }, [latest?.id]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!notice) return null;
  return (
    <div className="off-turn-notice" role="status">
      <span>
        <strong>{notice.title}</strong>
        {notice.actor}{notice.target && <> <span aria-hidden="true">→</span><span className="sr-only"> contra </span> {notice.target}</>}
        {notice.outcome && ` · ${notice.outcome}`}
      </span>
      <button type="button" onClick={() => onFocus(notice.point)} aria-label={`Ver a ${notice.actor} en el tablero`}>Ver</button>
    </div>
  );
}
