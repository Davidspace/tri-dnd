import test from 'node:test';
import assert from 'node:assert/strict';
import { groupChanges, levelSteps, missingIn, recommendedChoices, recommendedIncreases } from './levelUp.js';

const base = { toLevel: 4, missing: [], hp: { roll: null }, choices: { spells: [] }, options: { abilityPoints: 0, subclasses: [], spells: null } };

test('solo salen los pasos con algo que decidir', () => {
  assert.deepEqual(levelSteps(base).map(({ id }) => id), ['pg', 'resumen']);
  const full = { ...base, options: { abilityPoints: 2, subclasses: [{ index: 'x' }], spells: { cantrips: 1, spells: 0 } } };
  assert.deepEqual(levelSteps(full).map(({ id }) => id), ['pg', 'caracteristicas', 'subclase', 'conjuros', 'resumen']);
  assert.equal(missingIn({ missing: [{ field: 'subclass' }] }, 'subclase').length, 1);
});

test('la propuesta reparte los puntos legales y respeta un dado ya tirado', () => {
  assert.deepEqual(recommendedIncreases({ classIndex: 'wizard', abilities: { int: 19, con: 12 }, points: 2 }), { int: 1, con: 1 });
  assert.deepEqual(recommendedIncreases({ classIndex: 'fighter', abilities: { str: 8, dex: 16 }, points: 2 }), { dex: 2 });
  const spell = (index, level) => ({ index, name: index, meta: { level } });
  const state = { ...base, options: { ...base.options, spells: { cantrips: 1, spells: 2, entries: [spell('a', 0), spell('b', 0), spell('c', 1), spell('d', 1), spell('e', 2)] } } };
  const patch = recommendedChoices(state, { class_index: 'wizard', abilities: {} });
  assert.equal(patch.hpMethod, 'fijo');
  assert.equal(patch.spells.length, 3);
  assert.ok(!('hpMethod' in recommendedChoices({ ...state, hp: { roll: 3 } }, { class_index: 'wizard' })));
});

test('los cambios se agrupan sin grupos vacíos', () => {
  assert.deepEqual(groupChanges([{ group: 'vida', key: 'pg' }]).map(({ label }) => label), ['Vida']);
});
