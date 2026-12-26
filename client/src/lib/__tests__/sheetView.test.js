import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHEET_TABS, backpack, equipmentSlots, itemFinish, itemIcon, resolveSheetTab, sheetTabForKey, vitality,
} from '../sheetView.js';

test('una sección desconocida en la URL abre Combate', () => {
  assert.equal(resolveSheetTab('conjuros'), 'conjuros');
  assert.equal(resolveSheetTab('inventada'), 'combate');
  assert.equal(resolveSheetTab(null), 'combate');
});

test('las flechas recorren las pestañas en círculo y el resto de teclas no las mueve', () => {
  const last = SHEET_TABS.at(-1).id;
  assert.equal(sheetTabForKey('combate', 'ArrowLeft'), last);
  assert.equal(sheetTabForKey(last, 'ArrowRight'), 'combate');
  assert.equal(sheetTabForKey('equipo', 'Home'), 'combate');
  assert.equal(sheetTabForKey('equipo', 'End'), last);
  assert.equal(sheetTabForKey('equipo', 'Enter'), null);
});

test('la barra de vida distingue sano, herido y caído sin salirse del marco', () => {
  assert.deepEqual(vitality({ hp_current: 20, hp_max: 20, hp_temp: 5 }), { percent: 100, tempPercent: 25, state: 'sano' });
  assert.equal(vitality({ hp_current: 10, hp_max: 20 }).state, 'sano');
  assert.equal(vitality({ hp_current: 9, hp_max: 20 }).state, 'herido');
  assert.equal(vitality({ hp_current: 0, hp_max: 20 }).state, 'caido');
  assert.deepEqual(vitality({ hp_current: 90, hp_max: 20, hp_temp: 90 }), { percent: 100, tempPercent: 100, state: 'sano' });
  // Una ficha recién creada aún no tiene PG: no está caída.
  assert.equal(vitality({ hp_current: 0, hp_max: 0 }).state, 'sano');
});

test('las ranuras explican qué objeto ocupa la mano libre', () => {
  const sword = { id: 'a', name: 'Espada larga', slot: 'mano-principal', weapon: { properties: ['versatile'] } };
  const shield = { id: 'b', name: 'Escudo', slot: 'escudo', armor: { category: 'Shield' } };
  const maul = { id: 'c', name: 'Mazo', slot: 'mano-principal', weapon: { properties: ['two-handed'] } };
  const rope = { id: 'd', name: 'Cuerda', slot: null };
  const bySlot = (inventory) => Object.fromEntries(equipmentSlots(inventory).map((entry) => [entry.slot, entry]));

  const guarded = bySlot([sword, shield, rope]);
  assert.equal(guarded['mano-principal'].item, sword);
  assert.equal(guarded['mano-secundaria'].takenBy, shield);
  assert.equal(guarded.escudo.takenBy, null);
  assert.equal(guarded.armadura.item, null);

  const heavy = bySlot([maul]);
  assert.equal(heavy['mano-secundaria'].takenBy, maul);
  assert.equal(heavy.escudo.takenBy, maul);
  assert.deepEqual(backpack([sword, shield, rope]), [rope]);
});

test('cada objeto tiene icono y el acabado sale de sus propiedades', () => {
  assert.equal(itemIcon({ armor: { category: 'Shield' } }), 'esquivar');
  assert.equal(itemIcon({ armor: { category: 'Heavy' } }), 'armadura');
  assert.equal(itemIcon({ weapon: { weaponRange: 'Ranged' } }), 'distancia');
  assert.equal(itemIcon({ weapon: { weaponRange: 'Melee' } }), 'melee');
  assert.equal(itemIcon({ name: 'Poción de curación' }), 'vial');
  assert.equal(itemIcon({ name: 'Cuerda' }), 'inventario');
  assert.equal(itemFinish({ weapon: { magical: true, silvered: true } }), 'magica');
  assert.equal(itemFinish({ weapon: { silvered: true } }), 'plateada');
  assert.equal(itemFinish({ name: 'Cuerda' }), null);
});
