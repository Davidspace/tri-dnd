// Qué botones ofrecen los recursos de clase y por qué están apagados. Espejo de
// lo que valida el servidor (`useClassResource`): anticipa, no decide.

const UNITS = { ki: 'puntos de ki', hechiceria: 'puntos de hechicería', imposicion: 'PG de reserva' };

/** «1 punto», «5 puntos». */
export const usesPhrase = (points) => `${points} ${points === 1 ? 'punto' : 'puntos'}`;

/** Niveles de espacio que suma una selección { nivel: cuántos }. */
export const recoveredLevels = (picked) => Object.entries(picked).reduce((sum, [level, count]) => sum + Number(level) * count, 0);

/** ¿Hace falta elegir algo antes de gastarlo? */
export function needsChoice(entry, combatant) {
  return entry.options.length > 0 || Boolean(entry.target || entry.exchange || entry.recover) || (entry.key === 'furia' && Boolean(combatant?.raging));
}

/** «2/3», o «∞» si no se agota. */
export const usesLabel = (entry) => (entry.unlimited ? '∞' : `${entry.left}/${entry.max}`);

/** Lo mismo en palabras, para quien no ve la cifra. */
export function usesText(entry) {
  if (entry.unlimited) return 'Usos ilimitados';
  return `Quedan ${entry.left} de ${entry.max} ${UNITS[entry.key] ?? (entry.max === 1 ? 'uso' : 'usos')}`;
}

/** Lo que le queda a la furia. */
export const rageText = (rounds) => (rounds === 1 ? 'La furia acaba al empezar tu próximo turno.' : `Quedan ${rounds} rondas de furia.`);

/** Por qué no se puede pagar ahora ese coste de turno; null si se puede. */
function costReason(cost, { gated, act, combatant }) {
  if (cost === 'accion') return act.message;
  if (act.reason && act.reason !== 'accion-gastada') return act.message;
  if (cost === 'adicional' && gated && combatant?.bonusUsed) return 'Ya has usado tu acción adicional.';
  return null;
}

/** Motivo por el que el botón del recurso está apagado, o null. */
export function resourceReason(entry, context) {
  const { gated, act, combatant, hp, max } = context;
  if (act.reason === 'inconsciente') return act.message;
  // Dejar la furia no gasta un uso: se ofrece aunque sea la última.
  if (entry.key === 'furia' && combatant?.raging) return costReason('adicional', context);
  // A cero todavía se pueden sacar puntos de un espacio.
  if (entry.exchange) return null;
  if (!entry.unlimited && !entry.left) return `Ya has usado ${entry.label}. Vuelve con un descanso ${entry.rest}.`;
  if (entry.key === 'oleada') {
    if (!gated) return 'La mesa está en modo libre. No hay turnos que gastar.';
    if (act.reason && act.reason !== 'accion-gastada') return act.message;
    if (combatant.surged) return 'Solo una vez por turno.';
    return combatant.actionUsed ? null : 'Todavía tienes tu acción. Úsala antes.';
  }
  // El ki también se gasta fuera de turno: cada técnica pone sus condiciones.
  if (entry.key === 'ki') return null;
  if (entry.recover) return entry.recover.reason;
  return costReason(entry.cost, context) ?? (entry.key === 'segundo-aliento' && hp >= max ? 'Tienes todos tus puntos de golpe.' : null);
}

/** Motivo por el que una opción concreta está apagada, o null. */
export function optionReason(entry, option, context) {
  if (entry.key !== 'ki') return costReason(option.cost, context);
  if (!context.gated) return 'La mesa está en modo libre. No hay turnos que gastar.';
  const paid = costReason(option.cost, context);
  if (paid || option.key !== 'rafaga') return paid;
  if (!context.combatant.attacked) return 'Primero tienes que atacar.';
  return context.combatant.attacksLeft > 0 ? 'Termina antes los ataques que te quedan.' : null;
}

/** Por qué no se pueden cambiar ahora puntos y espacios, o null. */
export const exchangeReason = (context) => costReason('adicional', context);

/** ¿Se enseña en la barra? Indomable aparece al fallar; la Recuperación arcana, fuera de combate. */
export const onHotbar = (entry, gated) => entry.key !== 'indomable' && !(entry.recover && gated);

/** A quién puede ir: Imponer las manos vale sobre uno mismo; inspirar, no. */
export function resourceTargets(entry, combatants, characterId) {
  if (!entry.target) return [];
  return combatants
    .filter((c) => c.kind === 'pj' && c.characterId && !c.dead && (entry.target === 'toque' || c.characterId !== characterId))
    .map((c) => ({ id: c.characterId, name: c.characterId === characterId ? `${c.name} (tú)` : c.name, hp: c.hpCurrent, max: c.hpMax }));
}
