// Explorar la progresión hasta el nivel 20 (issue #75). Es una libreta aparte:
// mirar, marcar favoritos o simular no toca la ficha ni gasta el hito.
import { db } from '../db.js';
import { classProgression } from './classProgression.js';
import { compareCharacters } from './levelComparison.js';
import { planLevel, subclassChoice } from './levelPlan.js';
import { featureIsAutomatic } from '../rules/classFeatures.js';
import { MAX_LEVEL } from '../rules/leveling.js';

const saved = (id) => JSON.parse(db.prepare('SELECT data FROM level_plans WHERE character_id = ?').get(id)?.data ?? '{}');

// Sube en el papel con el valor fijo de PG. Lo que falte por elegir se ignora.
function project(character, { toLevel, abilities = {} }) {
  let sheet = character;
  const notes = [];
  while (sheet.level < toLevel) {
    const level = sheet.level + 1;
    const plan = planLevel(sheet, { abilityIncreases: abilities[level] ?? {} });
    for (const { text } of plan.invalid) notes.push(`Nivel ${level}: ${text}`);
    sheet = plan.next;
  }
  return { changes: compareCharacters(character, sheet), abilities: JSON.parse(sheet.abilities), notes };
}

export function progressionFor(character) {
  const { favourites = [], simulation = null } = saved(character.id);
  const levels = classProgression(character.class_index);
  const own = JSON.parse(character.subclass || 'null');
  const branch = subclassChoice(character.class_index);
  const mark = (feature) => ({ ...feature, automatic: featureIsAutomatic(feature.index), favourite: favourites.includes(feature.index) });
  return {
    level: character.level,
    subclass: own,
    subclassLevel: branch?.level ?? null,
    levels: levels.map((entry, position) => ({
      level: entry.level,
      profBonus: entry.profBonus,
      improvement: entry.abilityScoreBonuses > (levels[position - 1]?.abilityScoreBonuses ?? 0),
      spellSlots: entry.spellSlots,
      features: entry.features.map(mark),
      subclassFeatures: entry.subclassFeatures.filter(({ subclass }) => !own || subclass === own.index).map(mark),
    })),
    simulation: simulation && simulation.toLevel > character.level ? { ...simulation, ...project(character, simulation), choices: simulation.abilities ?? {} } : null,
  };
}

/** Guarda favoritos y simulación. Devuelve un error si la simulación no tiene sentido. */
export function saveProgressionPlan(character, { favourites, simulation }) {
  const data = saved(character.id);
  if (favourites !== undefined) {
    if (!Array.isArray(favourites) || favourites.length > 200 || favourites.some((index) => typeof index !== 'string' || index.length > 120)) return 'Favoritos no válidos';
    data.favourites = [...new Set(favourites)];
  }
  if (simulation !== undefined) {
    if (simulation === null) delete data.simulation;
    else {
      const { toLevel, abilities = {} } = simulation;
      if (!Number.isInteger(toLevel) || toLevel <= character.level || toLevel > MAX_LEVEL) return `Elige un nivel entre ${character.level + 1} y ${MAX_LEVEL}`;
      if (!abilities || typeof abilities !== 'object' || JSON.stringify(abilities).length > 2000) return 'Simulación no válida';
      data.simulation = { toLevel, abilities };
    }
  }
  db.prepare('INSERT INTO level_plans (character_id, data) VALUES (?, ?) ON CONFLICT(character_id) DO UPDATE SET data = excluded.data')
    .run(character.id, JSON.stringify(data));
  return null;
}
