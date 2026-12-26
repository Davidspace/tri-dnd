// Usos de los recursos de clase: los que quedan, su gasto y lo que devuelve
// cada descanso. Lo que hace cada uno vive en `useClassResource.js`.
import { db } from '../db.js';
import { classResources, hasUses, resourcesAfterRest } from '../rules/classFeatures.js';

const read = (characterId) => db
  .prepare('SELECT id, kind, class_index, level, abilities, class_resources, inspiration_die FROM characters WHERE id = ?').get(characterId);
const spentOf = (row) => JSON.parse(row.class_resources || '{}');

export function resourcesFor(row) {
  return row.kind === 'pj' ? classResources(row.class_index, row.level, spentOf(row), JSON.parse(row.abilities || '{}')) : [];
}

const find = (row, key) => row && resourcesFor(row).find((entry) => entry.key === key);

export function resourceLeft(characterId, key) {
  const entry = find(read(characterId), key);
  return entry?.unlimited ? Infinity : entry?.left ?? 0;
}

/** Gasta usos o puntos. Devuelve false, sin tocar nada, si no quedan bastantes. */
export function spendResource(characterId, key, amount = 1) {
  const row = read(characterId);
  const entry = find(row, key);
  if (!Number.isInteger(amount) || amount < 1 || !hasUses(entry, amount)) return false;
  if (entry.unlimited) return true;
  const spent = spentOf(row);
  // `left` nunca baja de 0: si el máximo cayó, no se arrastra la deuda.
  db.prepare('UPDATE characters SET class_resources = ? WHERE id = ?')
    .run(JSON.stringify({ ...spent, [key]: entry.max - entry.left + amount }), characterId);
  return true;
}

/** Devuelve lo que repone un descanso ('corto' o 'largo'). ¿Cambió algo? */
export function restoreResources(characterId, rest) {
  const row = read(characterId);
  const before = row.class_resources || '{}';
  const after = JSON.stringify(resourcesAfterRest(row.class_index, spentOf(row), rest, row.level));
  // La inspiración recibida dura 10 minutos: ningún descanso la conserva.
  db.prepare('UPDATE characters SET class_resources = ?, inspiration_die = NULL WHERE id = ?').run(after, characterId);
  db.prepare('UPDATE combatants SET raging = 0 WHERE character_id = ?').run(characterId);
  return before !== after;
}
