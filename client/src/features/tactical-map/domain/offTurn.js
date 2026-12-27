import { projectBoardPoint } from './camera.js';

const tokenOf = (ref, tokens) => ref && tokens.find((token) => token.visible !== false &&
  (ref.characterId != null ? token.characterId === ref.characterId : ref.mapTokenId != null && token.serverId === ref.mapTokenId));

/**
 * Lo que hace alguien sin ser su turno: una reacción o una acción legendaria.
 * Solo se anuncia con las fichas que esta pantalla ya ve; si falta cualquiera
 * de las dos puntas, no hay aviso.
 */
export function offTurnAction(visual, { combatants = [], tokens = [] } = {}) {
  if (!visual?.turnId) return null;
  const legendary = visual.type === 'legendary';
  if (!legendary && visual.type !== 'hit' && visual.type !== 'miss') return null;
  const actor = tokenOf(legendary ? visual : visual.from, tokens);
  const target = legendary ? null : tokenOf(visual, tokens);
  if (!actor || (!legendary && !target)) return null;
  const turn = combatants.find(({ id }) => id === visual.turnId);
  const acting = turn && (turn.characterId != null ? turn.characterId === actor.characterId : turn.mapTokenId === actor.serverId);
  if (acting) return null;
  return {
    id: visual.id,
    title: legendary ? visual.text : 'Reacción',
    actor: actor.name,
    target: target?.name ?? null,
    outcome: legendary ? null : visual.type === 'hit' ? 'impacta' : 'falla',
    point: {
      x: target ? (actor.position.x + target.position.x) / 2 : actor.position.x,
      z: target ? (actor.position.z + target.position.z) / 2 : actor.position.z,
    },
  };
}

/** ¿Se ve ya ese punto sin mover la cámara? */
export function inView(point, target, zoom, view, viewport) {
  const { x, y } = projectBoardPoint(point, target, zoom, view);
  return Math.abs(x) < viewport.width / 2 - 24 && Math.abs(y) < viewport.height / 2 - 90;
}
