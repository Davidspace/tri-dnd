import test from 'node:test';
import assert from 'node:assert/strict';
import { inView, offTurnAction } from '../domain/offTurn.js';
import { TILT_INITIAL } from '../domain/camera.js';

const tokens = [
  { id: 'a', name: 'Kael', characterId: 1, visible: true, position: { x: 2, z: 2 } },
  { id: 'b', name: 'Ogro', serverId: 9, visible: true, position: { x: 6, z: 2 } },
];
const combatants = [{ id: 10, kind: 'pj', characterId: 1 }, { id: 20, kind: 'enemigo', mapTokenId: 9 }];
const strike = { id: 'v', type: 'hit', characterId: 1, from: { mapTokenId: 9 }, turnId: 10 };

test('señala atacante y objetivo solo cuando quien golpea no tiene el turno', () => {
  const notice = offTurnAction(strike, { combatants, tokens });
  assert.deepEqual([notice.title, notice.actor, notice.target, notice.outcome], ['Reacción', 'Ogro', 'Kael', 'impacta']);
  assert.deepEqual(notice.point, { x: 4, z: 2 });
  assert.equal(offTurnAction({ ...strike, turnId: 20 }, { combatants, tokens }), null);
  assert.equal(offTurnAction({ ...strike, turnId: null }, { combatants, tokens }), null, 'fuera de combate no hay turnos');
  const legendary = offTurnAction({ id: 'l', type: 'legendary', mapTokenId: 9, text: 'Golpe de cola', turnId: 10 }, { combatants, tokens });
  assert.deepEqual([legendary.title, legendary.actor, legendary.target], ['Golpe de cola', 'Ogro', null]);
});

test('un atacante que esta pantalla no ve no da nombre ni posición', () => {
  assert.equal(offTurnAction({ ...strike, from: null }, { combatants, tokens }), null);
  assert.equal(offTurnAction(strike, { combatants, tokens: [tokens[0], { ...tokens[1], visible: false }] }), null);
});

test('con movimiento reducido solo hace falta mover la vista si no se ve a quien actúa', () => {
  const view = { tilt: TILT_INITIAL, azimuth: 0 };
  const viewport = { width: 1200, height: 800 };
  assert.equal(inView({ x: 5, z: 5 }, { x: 5, z: 5 }, 40, view, viewport), true);
  assert.equal(inView({ x: 5, z: 40 }, { x: 5, z: 5 }, 40, view, viewport), false);
  assert.equal(inView({ x: 40, z: 5 }, { x: 5, z: 5 }, 40, view, viewport), false);
});
