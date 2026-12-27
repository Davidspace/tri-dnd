import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { DURATIONS, NO_FILTERS, RANGES, filterSpells, spellFactsText } from '../lib/spellFilters.js';

const field = 'min-h-10 rounded-sm border border-bone/20 bg-night-950 px-2 text-sm text-bone';

/**
 * Filtros del libro de la ficha. `children` recibe los conjuros que encajan y
 * una función que describe cada uno (alcance, duración, ritual).
 */
export default function SpellBookFilters({ characterId, spells, prepared, editable, children }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [facts, setFacts] = useState({});
  const known = spells.map(({ index }) => index).sort().join(' ');

  useEffect(() => {
    if (!editable || !known) return undefined;
    const controller = new AbortController();
    api(`/characters/${characterId}/conjuros`, { signal: controller.signal }).then((response) => setFacts(response.spells)).catch(() => {});
    return () => controller.abort();
  }, [characterId, known, editable]);

  const set = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const shown = filterSpells(spells, { facts, prepared, filters });
  const active = Object.values(filters).some(Boolean);
  const measured = Object.keys(facts).length > 0;
  const toggles = [['prepared', 'Preparados'], ...(measured ? [['ritual', 'Ritual'], ['concentration', 'Concentración']] : [])];

  return (
    <>
      {spells.length > 1 && (
        <div role="search" aria-label="Filtrar el libro" className="mb-3 flex flex-wrap items-center gap-2">
          <input type="search" value={filters.text} onChange={(event) => set('text', event.target.value)} placeholder="Buscar conjuro"
            aria-label="Buscar conjuro" className={`${field} min-w-40 flex-1`} />
          {measured && (
            <>
              <select value={filters.range} onChange={(event) => set('range', event.target.value)} aria-label="Alcance" className={field}>
                <option value="">Cualquier alcance</option>
                {RANGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <select value={filters.duration} onChange={(event) => set('duration', event.target.value)} aria-label="Duración" className={field}>
                <option value="">Cualquier duración</option>
                {DURATIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </>
          )}
          {toggles.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filters[key]} onClick={() => set(key, !filters[key])}
              className={`min-h-10 rounded-sm border px-3 text-sm ${filters[key] ? 'border-gold bg-gold/15 text-gold' : 'border-bone/20 text-bone/75 hover:bg-bone/5'}`}>
              {label}
            </button>
          ))}
          <p role="status" className="basis-full text-xs text-bone/60">
            {active ? `${shown.length} de ${spells.length} conjuros` : `${spells.length} conjuros`}
            {active && <button type="button" onClick={() => setFilters(NO_FILTERS)} className="ml-3 min-h-8 text-gold underline underline-offset-4">Quitar filtros</button>}
          </p>
        </div>
      )}
      {children(shown, (spell) => spellFactsText(facts[spell.index]))}
    </>
  );
}
