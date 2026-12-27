import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmingConcentration } from '../store/concentration.js';
import { NO_FILTERS, durationBand, filterSpells, rangeBand, spellFactsText } from './spellFilters.js';

test('alcances y duraciones del SRD y de la biblioteca propia caen en su tramo', () => {
  const ranges = { Self: 'personal', Touch: 'toque', '30 feet': 'corto', '90 feet': 'medio', '45 metros': 'largo', '9 m': 'corto', '1 mile': 'largo', Special: null };
  for (const [text, band] of Object.entries(ranges)) assert.equal(rangeBand(text), band, text);
  const durations = { Instantaneous: 'instantanea', '1 round': 'minuto', 'Up to 1 minute': 'minuto', 'Up to 10 minutes': 'hora', '1 hour': 'hora', '8 hours': 'larga', '10 days': 'larga', 'Until dispelled': 'larga', Special: null };
  for (const [text, band] of Object.entries(durations)) assert.equal(durationBand(text), band, text);
  assert.equal(spellFactsText({ range: '60 feet', duration: 'Up to 1 minute', concentration: true, ritual: true }), '60 pies · Concentración, hasta 1 minuto · Ritual');
});

test('los filtros se combinan', () => {
  const spells = [{ index: 'a', name: 'Volar', level: 3 }, { index: 'b', name: 'Detectar magia', level: 1 }, { index: 'c', name: 'Luz', level: 0 }];
  const facts = { a: { range: 'Touch', duration: 'Up to 10 minutes', concentration: true }, b: { range: 'Self', duration: 'Up to 10 minutes', concentration: true, ritual: true }, c: { range: 'Touch', duration: '1 hour' } };
  const find = (filters) => filterSpells(spells, { facts, prepared: ['b'], filters: { ...NO_FILTERS, ...filters } }).map(({ index }) => index).join('');
  assert.equal(find({}), 'abc');
  assert.equal(find({ prepared: true }), 'bc');
  assert.equal(find({ range: 'toque', concentration: true }), 'a');
  assert.equal(find({ duration: 'hora', ritual: true, prepared: true }), 'b');
  assert.equal(find({ text: 'magia', range: 'toque' }), '');
});

test('cancelar no repite el lanzamiento y confirmar nombra lo que se pierde', async () => {
  const sent = [];
  let current = 'Volar';
  const cast = async (replace) => { sent.push(replace); return replace === current ? { ok: true } : { error: 'x', concentration: { current, next: 'Bendición' } }; };
  assert.deepEqual(await confirmingConcentration(cast, async () => false), { cancelled: true });
  assert.deepEqual(sent, [undefined]);
  // Si mientras decidía cambió lo que sostenía, se pregunta otra vez.
  const asked = [];
  assert.deepEqual(await confirmingConcentration(cast, async (change) => { asked.push(change.current); if (asked.length === 1) current = 'Dormir'; return true; }), { ok: true });
  assert.deepEqual(asked, ['Volar', 'Dormir']);
});
