// Filtros del libro de conjuros. El SRD da alcance y duración en inglés y la
// biblioteca propia los guarda como texto libre: aquí se ordenan por tramos.

export const RANGES = [
  ['personal', 'Personal'], ['toque', 'Toque'], ['corto', 'Hasta 30 pies'], ['medio', 'De 31 a 90 pies'], ['largo', 'Más de 90 pies'],
];
export const DURATIONS = [
  ['instantanea', 'Instantánea'], ['minuto', 'Hasta 1 minuto'], ['hora', 'Hasta 1 hora'], ['larga', 'Más de 1 hora'],
];

/** Tramo de alcance, o null si el texto no se deja medir (Especial…). */
export function rangeBand(range) {
  const text = String(range ?? '').toLowerCase();
  if (/self|personal|lanzador/.test(text)) return 'personal';
  if (/touch|toque/.test(text)) return 'toque';
  if (/sight|unlimited|mile|milla|vista|ilimitad|kil[oó]metro/.test(text)) return 'largo';
  const amount = parseFloat(text.replace(',', '.'));
  if (!Number.isFinite(amount)) return null;
  const feet = /metro|\d\s*m\b/.test(text) ? (amount / 1.5) * 5 : amount;
  return feet <= 30 ? 'corto' : feet <= 90 ? 'medio' : 'largo';
}

/** Tramo de duración, o null si es especial. */
export function durationBand(duration) {
  const text = String(duration ?? '').toLowerCase();
  if (/instant/.test(text)) return 'instantanea';
  if (/dispel|disipa|permanent/.test(text)) return 'larga';
  const amount = Number(/\d+/.exec(text)?.[0]);
  if (!amount) return null;
  if (/round|asalto|ronda|turn/.test(text)) return amount <= 10 ? 'minuto' : 'hora';
  if (/minut/.test(text)) return amount <= 1 ? 'minuto' : amount <= 60 ? 'hora' : 'larga';
  if (/hour|hora/.test(text)) return amount <= 1 ? 'hora' : 'larga';
  return /day|d[ií]a|week|semana|month|mes|year|a[ñn]o/.test(text) ? 'larga' : null;
}

const WORDS = [
  [/^up to/i, 'hasta'], [/^self/i, 'Personal'], [/^touch/i, 'Toque'], [/^sight/i, 'A la vista'], [/^unlimited/i, 'Ilimitado'], [/^special/i, 'Especial'],
  [/^instantaneous/i, 'Instantánea'], [/^until dispelled.*/i, 'Hasta disiparlo'], [/feet|foot/i, 'pies'], [/miles/i, 'millas'], [/mile/i, 'milla'],
  [/hours/i, 'horas'], [/hour/i, 'hora'], [/minutes/i, 'minutos'], [/minute/i, 'minuto'], [/rounds/i, 'asaltos'], [/round/i, 'asalto'], [/days/i, 'días'], [/day/i, 'día'],
];
const spanish = (text) => WORDS.reduce((result, [from, to]) => result.replace(from, to), String(text));

/** «60 pies · Concentración, hasta 1 minuto · Ritual» */
export function spellFactsText(facts) {
  if (!facts) return '';
  const duration = facts.duration && spanish(facts.duration);
  return [
    facts.range && spanish(facts.range),
    facts.concentration ? `Concentración${duration ? `, ${duration}` : ''}` : duration,
    facts.ritual && 'Ritual',
  ].filter(Boolean).join(' · ');
}

export const NO_FILTERS = { text: '', range: '', duration: '', prepared: false, ritual: false, concentration: false };

/** Se cumplen todos a la vez. Los trucos siempre cuentan como preparados. */
export function filterSpells(spells, { facts = {}, prepared = [], filters }) {
  const ready = new Set(prepared);
  const text = filters.text.trim().toLocaleLowerCase('es');
  return spells.filter((spell) => {
    const fact = facts[spell.index] ?? {};
    return (!text || spell.name.toLocaleLowerCase('es').includes(text))
      && (!filters.range || rangeBand(fact.range) === filters.range)
      && (!filters.duration || durationBand(fact.duration) === filters.duration)
      && (!filters.prepared || !Number(spell.level) || ready.has(spell.index))
      && (!filters.ritual || fact.ritual)
      && (!filters.concentration || fact.concentration);
  });
}
