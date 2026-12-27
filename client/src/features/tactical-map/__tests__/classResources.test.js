import test from 'node:test';
import assert from 'node:assert/strict';
import { needsChoice, optionReason, resourceReason, resourceTargets, usesLabel, usesText, exchangeReason, onHotbar, recoveredLevels } from '../domain/classResources.js';
import { flurryOnly, hasAttackLeft } from '../domain/attackFlow.js';
import { turnControl } from '../domain/turnControl.js';
import { weaponDamageModifier } from '../../../lib/dnd.js';
import { abilityEdge } from '../../../lib/proficiency.js';
import { unarmedSlot } from '../domain/weaponSlots.js';

const free = { allowed: true, reason: null, message: null };
const spentAct = { allowed: false, reason: 'accion-gastada', message: 'Ya has usado tu acción este turno.' };
const waiting = { allowed: false, reason: 'turno', message: 'Todavía no es tu turno.' };
const entry = (over) => ({ key: 'x', label: 'X', rest: 'largo', max: 2, left: 1, unlimited: false, pool: false, cost: null, target: null, options: [], ...over });
const context = (over) => ({ gated: true, act: free, combatant: {}, hp: 5, max: 10, ...over });

test('el motivo sigue lo que cuesta cada recurso', () => {
  const furia = entry({ key: 'furia', label: 'Furia', cost: 'adicional' });
  assert.equal(resourceReason(furia, context({ act: spentAct })), null, 'la acción gastada no la impide');
  assert.match(resourceReason(furia, context({ combatant: { bonusUsed: true } })), /adicional/);
  assert.match(resourceReason(furia, context({ act: waiting })), /no es tu turno/);
  assert.match(resourceReason({ ...furia, left: 0 }, context()), /Ya has usado Furia\. Vuelve con un descanso largo/);
  assert.equal(resourceReason({ ...furia, left: 0 }, context({ combatant: { raging: true } })), null, 'la última furia se puede dejar');
  assert.equal(resourceReason({ ...furia, left: null, max: null, unlimited: true }, context()), null);
  assert.match(resourceReason(entry({ key: 'canalizar', cost: 'accion' }), context({ act: spentAct })), /acción/);
  assert.match(resourceReason(entry({ key: 'segundo-aliento', cost: 'adicional' }), context({ hp: 10 })), /todos tus puntos/);
  assert.match(resourceReason(entry({ key: 'oleada' }), context()), /Todavía tienes/);
  assert.equal(resourceReason(entry({ key: 'oleada' }), context({ combatant: { actionUsed: true } })), null);
});

test('las técnicas de ki explican qué les falta', () => {
  const ki = entry({ key: 'ki' });
  const rafaga = { key: 'rafaga', cost: 'adicional' };
  assert.equal(resourceReason(ki, context({ act: waiting })), null, 'fuera de turno aún se puede gastar en una reacción');
  assert.match(optionReason(ki, rafaga, context()), /Primero tienes que atacar/);
  assert.match(optionReason(ki, rafaga, context({ combatant: { attacked: true, attacksLeft: 1 } })), /Termina antes/);
  assert.equal(optionReason(ki, rafaga, context({ act: spentAct, combatant: { attacked: true, attacksLeft: 0 } })), null);
  assert.match(optionReason(ki, { key: 'defensa', cost: 'adicional' }, context({ gated: false })), /modo libre/);
});

test('contadores, elección y destinatarios', () => {
  assert.equal(usesLabel(entry()), '1/2');
  assert.equal(usesLabel(entry({ unlimited: true })), '∞');
  assert.equal(usesText(entry({ key: 'imposicion', left: 8, max: 15 })), 'Quedan 8 de 15 PG de reserva');
  assert.equal(needsChoice(entry({ key: 'furia' }), {}), false);
  assert.equal(needsChoice(entry({ key: 'furia' }), { raging: true }), true);
  const group = [{ kind: 'pj', characterId: 1, name: 'Ana' }, { kind: 'pj', characterId: 2, name: 'Leo' }, { kind: 'pj', characterId: 3, name: 'Iris', dead: true }, { kind: 'enemigo', name: 'Orco' }];
  assert.deepEqual(resourceTargets(entry({ target: 'aliado' }), group, 1).map(({ id }) => id), [2]);
  assert.deepEqual(resourceTargets(entry({ target: 'toque' }), group, 1).map(({ name }) => name), ['Ana (tú)', 'Leo']);
});

test('la Ráfaga deja golpear con la acción gastada, solo desarmado', () => {
  const combatant = { id: 1, kind: 'pj', actionUsed: true, attacksLeft: 0, flurryLeft: 2 };
  assert.equal(flurryOnly(combatant), true);
  assert.equal(flurryOnly({ ...combatant, attacksLeft: 1 }), false);
  assert.equal(hasAttackLeft({ combatActive: true, combatant }), true);
  assert.equal(turnControl({ combatant, combatActive: true, turnId: 1 }).attack.allowed, true);
  assert.equal(turnControl({ combatant: { ...combatant, flurryLeft: 0 }, combatActive: true, turnId: 1 }).attack.allowed, false);
});

test('el golpe del monje usa el dado que manda el servidor', () => {
  const slot = unarmedSlot({ level: 5, abilities: { str: 10, dex: 16 }, unarmed: { modifier: 3, die: '1d6', flat: null } });
  assert.equal(slot.attackBonus, 6);
  assert.equal(slot.damageLabel, '1d6 + 3 contundente');
  assert.equal(unarmedSlot({ level: 1, abilities: { str: 14 } }).damageLabel, '3 contundente');
});

test('la furia suma al daño con Fuerza cuerpo a cuerpo y da ventaja en Fuerza', () => {
  const kra = { kind: 'pj', level: 9, abilities: { str: 16, dex: 14 }, inventory: [], raging: true, rage_bonus: 3 };
  const axe = { weaponRange: 'Melee', properties: ['thrown'] };
  assert.equal(weaponDamageModifier(kra, axe), 6);
  assert.equal(weaponDamageModifier(kra, axe, { thrown: true }), 3, 'lanzada no');
  assert.equal(weaponDamageModifier(kra, { weaponRange: 'Ranged' }), 2, 'a distancia no');
  assert.equal(weaponDamageModifier({ ...kra, abilities: { str: 14, dex: 16 } }, { weaponRange: 'Melee', properties: ['finesse'] }), 3, 'con Destreza no');
  assert.deepEqual(abilityEdge(kra, 'str', 'Atletismo'), { advantage: 'adv', label: 'Atletismo (ventaja: furia)' });
  assert.equal(abilityEdge(kra, 'dex', 'Sigilo').advantage, 'none');
  const heavy = [{ slot: 'armadura', armor: { category: 'Heavy' } }];
  assert.equal(abilityEdge({ ...kra, inventory: heavy }, 'str', 'x').advantage, 'none', 'se anulan');
  assert.equal(abilityEdge({ ...kra, inventory: heavy, raging: false }, 'dex', 'x').advantage, 'dis');
});

test('lo que concede el DM se suma o se anula con lo de la ficha', () => {
  const kra = { kind: 'pj', level: 1, inventory: [], raging: true };
  const adv = { mode: 'adv', reason: 'decisión del DM' };
  const dis = { ...adv, mode: 'dis' };
  assert.deepEqual(abilityEdge(kra, 'dex', 'Sigilo', adv), { advantage: 'adv', label: 'Sigilo (ventaja: decisión del DM)' });
  assert.equal(abilityEdge(kra, 'str', 'x', adv).label, 'x (ventaja: furia, decisión del DM)');
  assert.equal(abilityEdge(kra, 'str', 'x', dis).advantage, 'none');
  assert.equal(abilityEdge(kra, 'dex', 'x', dis).advantage, 'dis');
});

test('hechicería y recuperación arcana abren su panel y explican por qué no', () => {
  const sorcery = { key: 'hechiceria', left: 0, max: 5, pool: true, rest: 'largo', options: [], exchange: { create: [], convert: [] } };
  const fight = { gated: true, act: { allowed: true }, combatant: { bonusUsed: true }, hp: 10, max: 10 };
  assert.equal(needsChoice(sorcery, {}), true);
  assert.equal(resourceReason(sorcery, fight), null, 'a cero aún se convierten espacios');
  assert.match(exchangeReason(fight), /adicional/);
  assert.equal(exchangeReason({ ...fight, combatant: {} }), null);
  const recovery = { key: 'recuperacion-arcana', left: 1, max: 1, rest: 'largo', options: [], recover: { budget: 3, slots: [], reason: 'Se usa al terminar un descanso corto.' } };
  assert.equal(needsChoice(recovery, {}), true);
  assert.equal(resourceReason(recovery, { gated: false, act: {} }), 'Se usa al terminar un descanso corto.');
  assert.deepEqual([onHotbar(recovery, true), onHotbar(recovery, false), onHotbar({ key: 'indomable' }, false)], [false, true, false]);
  assert.equal(recoveredLevels({ 1: 2, 3: 1 }), 5);
});
