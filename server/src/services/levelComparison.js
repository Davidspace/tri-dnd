// Antes y después de una subida (issue #73): se mira la ficha con las mismas
// reglas que usa la mesa y solo se devuelve lo que cambia de verdad.
import { classLevel } from './classProgression.js';
import { resourcesFor } from './classResources.js';
import { spellProfile } from './characterSpells.js';
import { slotState } from './spellSlots.js';
import { abilityModifier, proficiencyBonus } from '../rules/abilities.js';
import { ABILITY_KEYS, ABILITY_NAMES, SKILLS, characterSaveBonus, skillCheckBonus } from '../rules/checks.js';
import { attacksPerAction } from '../rules/classFeatures.js';
import { computeArmorClass } from '../rules/equipment.js';
import { weaponAttackBonus } from '../rules/proficiency.js';

const json = (value, fallback) => (value && typeof value === 'object' ? value : JSON.parse(value || 'null') ?? fallback);
const signed = (value) => (value >= 0 ? `+${value}` : `−${Math.abs(value)}`);

/** Los números de la ficha que puede mover un nivel, con su nombre en la mesa. */
export function characterNumbers(row) {
  const sheet = {
    ...row,
    abilities: json(row.abilities, {}),
    inventory: json(row.inventory, []),
    weapon_proficiencies: json(row.weapon_proficiencies, []),
  };
  const numbers = [
    ['pg', 'vida', 'Puntos de golpe máximos', row.hp_max],
    ['dados', 'vida', 'Dados de golpe', row.level],
    ['ca', 'combate', 'Clase de armadura', computeArmorClass(sheet)],
    ['iniciativa', 'combate', 'Iniciativa', abilityModifier(sheet.abilities.dex ?? 10), signed],
    ['ataques', 'combate', 'Ataques por acción', attacksPerAction(row.class_index, row.level)],
    ['competencia', 'base', 'Bonificador de competencia', proficiencyBonus(row.level), signed],
  ];
  for (const key of ABILITY_KEYS) {
    numbers.push([`caracteristica-${key}`, 'base', ABILITY_NAMES[key], sheet.abilities[key] ?? 10]);
    numbers.push([`salvacion-${key}`, 'salvaciones', ABILITY_NAMES[key], characterSaveBonus(row, key), signed]);
  }
  for (const [key, skill] of Object.entries(SKILLS)) {
    numbers.push([`habilidad-${key}`, 'habilidades', skill.name ?? skill.label ?? key, skillCheckBonus(row, key), signed]);
  }
  for (const item of sheet.inventory.filter((entry) => entry.weapon && entry.slot)) {
    numbers.push([`arma-${item.id ?? item.srdIndex ?? item.name}`, 'combate', `Ataque con ${item.name}`, weaponAttackBonus(sheet, item), signed]);
  }
  const progression = classLevel(row.class_index, row.level);
  if (progression?.spellSlots.some(Boolean) || progression?.cantripsKnown) {
    const { attackBonus, saveDc } = spellProfile(row);
    numbers.push(['cd', 'conjuros', 'CD de tus conjuros', saveDc], ['ataque-conjuro', 'conjuros', 'Ataque con conjuros', attackBonus, signed]);
  }
  for (const { level, total, kind } of slotState(row) ?? []) {
    numbers.push([`espacios-${kind ?? ''}${kind === 'pacto' ? '' : level}`, 'conjuros',
      kind === 'pacto' ? 'Espacios de pacto' : kind === 'arcano' ? `Arcano místico de nivel ${level}` : `Espacios de nivel ${level}`,
      total, kind === 'pacto' ? (count) => `${count} de nivel ${level}` : undefined, level]);
  }
  for (const { key, label, max, unlimited } of resourcesFor(row)) {
    numbers.push([`recurso-${key}`, 'recursos', label, unlimited ? 'Sin límite' : max]);
  }
  return numbers.map(([key, group, label, value, format, extra]) => ({ key, group, label, value, text: format ? format(value) : String(value), extra }));
}

/** Solo las diferencias reales, en el orden de la ficha. */
export function compareCharacters(before, after) {
  const old = new Map(characterNumbers(before).map((entry) => [entry.key, entry]));
  const changes = [];
  for (const entry of characterNumbers(after)) {
    const last = old.get(entry.key);
    old.delete(entry.key);
    if (last && last.value === entry.value && last.extra === entry.extra) continue;
    changes.push({ key: entry.key, group: entry.group, label: entry.label, before: last?.text ?? null, after: entry.text });
  }
  for (const gone of old.values()) changes.push({ key: gone.key, group: gone.group, label: gone.label, before: gone.text, after: null });
  return changes;
}
