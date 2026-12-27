import test from 'node:test';
import assert from 'node:assert/strict';
import { damageBreakdown, groupByRound } from '../domain/combatLog.js';

test('el registro se agrupa por rondas sin cambiar el orden', () => {
  const messages = [[1, null], [2, 1], [3, 1], [4, 2], [5, null], [6, 1]].map(([id, round]) => ({ id, round }));
  const groups = groupByRound(messages);
  assert.deepEqual(groups.map(({ round, messages: list }) => [round, list.map(({ id }) => id)]),
    [[null, [1]], [1, [2, 3]], [2, [4]], [null, [5]], [1, [6]]]);
  assert.deepEqual(groupByRound(), []);
});

test('el desglose separa lo tirado, las defensas, la media salvación y lo aplicado', () => {
  const breakdown = damageBreakdown({
    componentes: [{ tipo: 'fire', tirado: 14, aplicado: 7, ajuste: 'resistance' }, { tipo: 'slashing', tirado: 5, aplicado: 5, ajuste: 'normal' }],
    mitad: true, critico: true, absorbido: true, notas: [], final: 12,
  });
  assert.deepEqual(breakdown.parts.map(({ text }) => text),
    ['14 fuego → 7 (resistencia)', '5 cortante', 'mitad por la salvación', 'PG temporales absorben parte']);
  assert.equal(breakdown.final, 12);
  assert.equal(breakdown.critical, true);
  assert.equal(damageBreakdown(null), null);
});
