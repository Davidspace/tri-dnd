// La furia del bárbaro (SRD 5.1) y todo lo que cambia mientras dura.
// `combatants.raging` son las rondas que le quedan (10 = 1 minuto) y
// `rage_fed`, si ha atacado a un enemigo o ha sufrido daño desde el final de su
// último turno: sin eso, la furia se apaga sola.
import { db } from '../db.js';
import { rageDamage } from '../rules/classFeatures.js';
import { checkDisadvantage } from '../rules/checks.js';
import { weaponAbility } from '../rules/proficiency.js';
import { notifyCharacter, postSystemMessage } from './liveMap.js';

export const RAGE_ROUNDS = 10;
const PHYSICAL = ['bludgeoning', 'piercing', 'slashing'];

const inventoryOf = (character) =>
  (Array.isArray(character.inventory) ? character.inventory : JSON.parse(character.inventory || '[]'));

export function isRaging(character) {
  return character?.class_index === 'barbarian' && Boolean(
    db.prepare('SELECT 1 FROM combatants WHERE character_id = ? AND campaign_id = ? AND raging > 0').get(character.id, character.campaign_id)
  );
}

/** ¿Tiene los beneficios? La armadura pesada los quita, pero no la furia. */
export function rageActive(character) {
  return isRaging(character)
    && !inventoryOf(character).some((item) => item.slot === 'armadura' && item.armor?.category === 'Heavy');
}

/** Tipos de daño a la mitad por la furia. */
export const rageResistances = (character) => (rageActive(character) ? PHYSICAL : []);

/** Daño extra de un ataque cuerpo a cuerpo; con un arma sutil, solo si usa Fuerza. */
export function rageBonus(character, weapon = null) {
  if (!rageActive(character)) return 0;
  const shaped = { ...character, abilities: typeof character.abilities === 'string' ? JSON.parse(character.abilities) : character.abilities };
  if (weapon && weaponAbility(shaped, weapon) !== 'str') return 0;
  return rageDamage(character.level);
}

/**
 * Ventaja o desventaja propia de un PJ en una prueba o salvación: la furia
 * ayuda en Fuerza y la armadura sin competencia estorba en Fuerza y Destreza.
 */
export function characterEdge(character, ability) {
  return { advantage: ability === 'str' && rageActive(character), disadvantage: checkDisadvantage(character, ability) };
}

export function startRage(combatantId) {
  db.prepare('UPDATE combatants SET raging = ? WHERE id = ?').run(RAGE_ROUNDS, combatantId);
}

/** Atacar a un enemigo o sufrir daño mantiene viva la furia. */
export function feedRage(combatantId) {
  if (combatantId) db.prepare('UPDATE combatants SET rage_fed = 1 WHERE id = ?').run(combatantId);
}

function endRage(row, reason) {
  db.prepare('UPDATE combatants SET raging = 0 WHERE id = ?').run(row.id);
  postSystemMessage(row.campaign_id, `La furia de ${row.name} se apaga: ${reason}.`);
  notifyCharacter(row.campaign_id, row.character_id);
}

/** Al empezar su turno pasa una ronda del minuto. */
export function tickRage(combatantId) {
  const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND raging > 0').get(combatantId);
  if (!row) return;
  if (row.raging === 1) endRage(row, 'ha pasado un minuto');
  else db.prepare('UPDATE combatants SET raging = raging - 1 WHERE id = ?').run(row.id);
}

/** Al acabar su turno se apaga si nada la ha alimentado. Desde nivel 15 aguanta. */
export function settleRage(combatantId) {
  const row = db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatantId);
  if (!row) return;
  const level = row.character_id && db.prepare('SELECT level FROM characters WHERE id = ?').get(row.character_id)?.level;
  if (row.raging > 0 && !row.rage_fed && level < 15) endRage(row, 'no ha atacado ni sufrido daño desde su último turno');
  db.prepare('UPDATE combatants SET rage_fed = 0 WHERE id = ?').run(row.id);
}
