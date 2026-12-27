// Usos de los recursos de clase: los que quedan, su gasto y lo que devuelve
// cada descanso. Lo que hace cada uno vive en `useClassResource.js`.
import { db } from '../db.js';
import { SLOT_COST, arcaneRecoveryBudget, classResources, hasUses, resourcesAfterRest } from '../rules/classFeatures.js';
import { slotState } from './spellSlots.js';

const read = (characterId) => db
  .prepare('SELECT id, kind, campaign_id, class_index, level, abilities, spells, class_resources, inspiration_die FROM characters WHERE id = ?').get(characterId);
const spentOf = (row) => JSON.parse(row.class_resources || '{}');

const inCombat = ({ campaign_id: id }) => Boolean(id && db.prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?').get(id)?.combat_active);

// Lo que el hechicero y el mago pueden hacer con sus espacios ahora mismo, y
// por qué no cuando no se puede.
function withSlots(row, entry) {
  if (!['hechiceria', 'recuperacion-arcana'].includes(entry.key)) return entry;
  const slots = slotState(row) ?? [];
  if (entry.key === 'hechiceria') {
    return {
      ...entry,
      exchange: {
        create: Object.entries(SLOT_COST).filter(([, points]) => points <= entry.max).map(([level, points]) => ({
          level: Number(level), points, reason: points > entry.left ? `Cuesta ${points} puntos y te quedan ${entry.left}.` : null,
        })),
        convert: slots.map(({ level, total, used }) => ({
          level, left: total - used, points: Math.min(level, entry.max - entry.left),
          reason: used >= total ? `No te quedan espacios de nivel ${level}.` : entry.left >= entry.max ? 'Tienes todos los puntos.' : null,
        })),
      },
    };
  }
  const spent = slots.filter(({ level, used }) => level <= 5 && used > 0).map(({ level, used }) => ({ level, used }));
  return {
    ...entry,
    recover: {
      budget: arcaneRecoveryBudget(row.level), slots: spent,
      // Sin mesa no hay quien declare descansos: lo decide el jugador.
      reason: inCombat(row) ? 'Se usa al terminar un descanso corto, no en combate.'
        : row.campaign_id && !spentOf(row).descanso ? 'Se usa al terminar un descanso corto.'
        : spent.length ? null : 'No tienes espacios gastados de nivel 5 o menos.',
    },
  };
}

export function resourcesFor(row) {
  if (row.kind !== 'pj') return [];
  return classResources(row.class_index, row.level, spentOf(row), JSON.parse(row.abilities || '{}')).map((entry) => withSlots(row, entry));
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

/** Devuelve puntos ya gastados. */
export function regainResource(characterId, key, amount) {
  const row = read(characterId);
  const entry = find(row, key);
  const used = Math.max(0, entry.max - entry.left - amount);
  const { [key]: _old, ...spent } = spentOf(row);
  db.prepare('UPDATE characters SET class_resources = ? WHERE id = ?').run(JSON.stringify(used ? { ...spent, [key]: used } : spent), characterId);
}

/** Al empezar un combate se cierra lo que solo vale nada más descansar. */
export function closeRestWindow(campaignId) {
  db.prepare("UPDATE characters SET class_resources = json_remove(class_resources, '$.descanso') WHERE campaign_id = ? AND class_index = 'wizard'").run(campaignId);
}

/** Devuelve lo que repone un descanso ('corto' o 'largo'). ¿Cambió algo? */
export function restoreResources(characterId, rest) {
  const row = read(characterId);
  const before = row.class_resources || '{}';
  const left = resourcesAfterRest(row.class_index, spentOf(row), rest, row.level);
  const after = JSON.stringify(left);
  // `descanso` marca que acaba de terminar uno corto: es cuando el mago
  // puede usar la Recuperación arcana.
  const stored = rest === 'corto' && row.class_index === 'wizard' ? JSON.stringify({ ...left, descanso: 1 }) : after;
  // La inspiración recibida dura 10 minutos: ningún descanso la conserva.
  db.prepare('UPDATE characters SET class_resources = ?, inspiration_die = NULL WHERE id = ?').run(stored, characterId);
  db.prepare('UPDATE combatants SET raging = 0 WHERE character_id = ?').run(characterId);
  return JSON.stringify({ ...JSON.parse(before), descanso: undefined }) !== after;
}
