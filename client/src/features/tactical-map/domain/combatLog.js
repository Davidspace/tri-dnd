import { DAMAGE_TYPE_NAMES } from '../../../lib/dnd.js';

/** Tramos seguidos de la misma ronda, sin alterar el orden de los mensajes. */
export function groupByRound(messages = []) {
  const groups = [];
  for (const message of messages) {
    const round = message.round ?? null;
    const last = groups.at(-1);
    if (last && last.round === round) last.messages.push(message);
    else groups.push({ key: message.id, round, messages: [message] });
  }
  return groups;
}

const ADJUSTMENTS = {
  resistance: 'resistencia',
  vulnerability: 'vulnerabilidad',
  immunity: 'inmunidad',
  cancelled: 'resistencia y vulnerabilidad se anulan',
};

/** De lo que salió en los dados a lo que se restó, en frases cortas. */
export function damageBreakdown(detail) {
  if (!detail?.componentes) return null;
  const parts = detail.componentes.map(({ tipo, tirado, aplicado, ajuste }) => {
    const name = `${tirado} ${DAMAGE_TYPE_NAMES[tipo] ?? 'de daño'}`;
    return ADJUSTMENTS[ajuste] ? { text: `${name} → ${aplicado} (${ADJUSTMENTS[ajuste]})`, tone: ajuste } : { text: name, tone: 'normal' };
  });
  if (detail.mitad) parts.push({ text: 'mitad por la salvación', tone: 'half' });
  for (const text of detail.notas ?? []) parts.push({ text, tone: 'note' });
  if (detail.absorbido) {
    parts.push({ text: detail.absorbido === true ? 'PG temporales absorben parte' : `${detail.absorbido} a los PG temporales`, tone: 'note' });
  }
  return { parts, final: detail.final, critical: Boolean(detail.critico) };
}
