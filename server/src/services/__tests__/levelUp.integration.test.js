// Subida de nivel por hitos (épica #21): el dado lo fija el servidor, el
// borrador no toca la ficha, confirmar suma una sola vez y corregir no duplica.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

const slots = { 1: [2], 2: [3], 3: [4, 2], 4: [4, 3], 5: [4, 3, 2] };

function compendium(db) {
  const entry = db.prepare('INSERT INTO srd_entries (category, idx, name_en, name_es, data) VALUES (?, ?, ?, ?, ?)');
  const ref = (index) => ({ index });
  entry.run('classes', 'fighter', 'Fighter', 'Guerrero', JSON.stringify({ index: 'fighter', hit_die: 10 }));
  entry.run('classes', 'wizard', 'Wizard', 'Mago', JSON.stringify({ index: 'wizard', hit_die: 6, spellcasting: { spellcasting_ability: ref('int') } }));
  entry.run('subclasses', 'champion', 'Champion', 'Campeón', JSON.stringify({ class: ref('fighter') }));
  entry.run('subclasses', 'evocation', 'Evocation', 'Evocación', JSON.stringify({ class: ref('wizard') }));
  entry.run('features', 'improved-critical', 'Improved Critical', 'Crítico mejorado', JSON.stringify({ class: ref('fighter'), subclass: ref('champion'), level: 3 }));
  entry.run('features', 'sculpt-spells', 'Sculpt Spells', 'Esculpir conjuros', JSON.stringify({ class: ref('wizard'), subclass: ref('evocation'), level: 2 }));
  entry.run('features', 'action-surge-1-use', 'Action Surge', 'Oleada de acción', JSON.stringify({ class: ref('fighter'), level: 2 }));
  for (const [level, count] of [[0, 6], [1, 12], [2, 8], [3, 6]]) {
    for (let i = 1; i <= count; i += 1) {
      entry.run('spells', `s${level}-${i}`, `Spell ${level}.${i}`, `Conjuro ${level}.${i}`, JSON.stringify({ index: `s${level}-${i}`, level, classes: [ref('wizard')] }));
    }
  }
  const row = db.prepare('INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, cantrips_known, spells_known, spell_slots, class_specific) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)');
  for (let level = 1; level <= 5; level += 1) {
    const prof = level === 5 ? 3 : 2;
    row.run('fighter', level, prof, level >= 4 ? 1 : 0, null, '[]', '{}');
    row.run('wizard', level, prof, level >= 4 ? 1 : 0, level >= 4 ? 4 : 3, JSON.stringify([...slots[level], 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 9)), '{}');
  }
}

async function table(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    compendium(db);
    const dm = await registerUser(server.baseUrl, { username: 'dama' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const other = await registerUser(server.baseUrl, { username: 'curiosa' });
    const call = (cookie) => async (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    const as = { dm: call(dm), player: call(player), other: call(other) };
    const { id: campaignId, inviteCode } = (await as.dm('POST', '/campaigns', { campaignType: 'campana', name: 'Mesa' })).body.campaign;
    for (const who of ['player', 'other']) await as[who]('POST', '/campaigns/join', { code: inviteCode });
    const hero = (name, classIndex, { con = 14, spells = {}, hp = 12 } = {}) => Number(db.prepare(`INSERT INTO characters
      (user_id, campaign_id, name, class_index, race_index, level, abilities, hp_max, hp_current, ac, status, kind, spells, save_proficiencies)
      SELECT id, ?, ?, ?, 'human', 1, ?, ?, ?, 12, 'complete', 'pj', ?, '["str","con"]' FROM users WHERE username = 'jugadora'`)
      .run(campaignId, name, classIndex, JSON.stringify({ str: 16, dex: 12, con, int: 15, wis: 10, cha: 8 }), hp, hp, JSON.stringify(spells)).lastInsertRowid);
    const row = (id) => db.prepare('SELECT * FROM characters WHERE id = ?').get(id);
    const grant = (level, reason) => as.dm('POST', `/campaigns/${campaignId}/nivel`, { level, reason });
    const up = async (id, choices = {}) => {
      const toLevel = row(id).level + 1;
      if (Object.keys(choices).length) {
        const saved = await as.player('PUT', `/characters/${id}/subida`, { toLevel, ...choices });
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
      }
      const done = await as.player('POST', `/characters/${id}/subir-nivel`, { toLevel });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      return done.body;
    };
    await run({ server, db, dm, player, other, as, campaignId, hero, row, grant, up });
  } finally {
    db.close();
    await server.stop();
  }
}

test('el dado de PG lo fija el servidor y confirmar dos veces suma una', { timeout: 40000 }, () => table(async ({ as, hero, row, grant, db }) => {
  const id = hero('Brunilda', 'fighter');
  const url = `/characters/${id}`;
  assert.equal((await as.player('POST', `${url}/subida/dado`, { toLevel: 2 })).status, 400, 'sin hito no hay dado');
  await grant(3);
  assert.equal((await as.other('POST', `${url}/subida/dado`, { toLevel: 2 })).status, 403);
  assert.equal((await as.dm('GET', `${url}/subida`)).status, 403, 'el borrador no lo ve ni el DM');

  // Antes de tirar se puede elegir el valor fijo.
  const fixed = (await as.player('PUT', `${url}/subida`, { toLevel: 2, hpMethod: 'fijo' })).body.state;
  assert.equal(fixed.hp.gain, 8);
  const [one, two] = await Promise.all([1, 2].map(() => as.player('POST', `${url}/subida/dado`, { toLevel: 2 })));
  const { roll } = one.body.state.hp;
  assert.ok(roll >= 1 && roll <= 10);
  assert.equal(two.body.state.hp.roll, roll, 'dos dispositivos reciben el mismo dado');
  assert.equal((await as.player('GET', `${url}/subida`)).body.state.hp.roll, roll, 'y también al volver');
  assert.match((await as.player('PUT', `${url}/subida`, { toLevel: 2, hpMethod: 'fijo' })).body.error, /Ya has tirado/);
  assert.equal(row(id).hp_max, 12);

  assert.equal((await as.player('POST', `${url}/subir-nivel`, { toLevel: 3 })).status, 400, 'no se salta el primer nivel pendiente');
  assert.equal((await as.player('POST', `${url}/subir-nivel`, {})).status, 400);
  const answers = await Promise.all([1, 2].map(() => as.player('POST', `${url}/subir-nivel`, { toLevel: 2, hpRoll: 10 })));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(row(id).level, 2);
  assert.equal(row(id).hp_max, 12 + roll + 2);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM character_levelups').get().n, 1);
}));

test('el borrador se retoma desde otra sesión y explica lo que ya no vale', { timeout: 40000 }, () => table(async ({ as, hero, row, grant, db, up }) => {
  const id = hero('Elda', 'wizard', { spells: { known: [{ index: 's0-1', name: 'Conjuro 0.1', level: 0 }], prepared: [], slots: { 1: 2 } } });
  const url = `/characters/${id}/subida`;
  await grant(5);
  const before = JSON.stringify(row(id));
  const start = (await as.player('GET', url)).body.state;
  assert.deepEqual([start.options.spells.cantrips, start.options.spells.spells], [2, 8], 'también lo que le faltaba de antes');
  assert.ok(start.missing.some(({ field }) => field === 'subclass'));
  assert.match((await as.player('PUT', url, { toLevel: 2, spells: ['s3-1'] })).body.error, /todavía no alcanzas/);
  assert.match((await as.player('PUT', url, { toLevel: 2, spells: ['s0-1'] })).body.error, /Ya conoces/);
  assert.match((await as.player('PUT', url, { toLevel: 2, abilityIncreases: { int: 2 } })).body.error, /no concede mejora/);
  assert.match((await as.player('PUT', url, { toLevel: 2, subclass: { index: 'champion' } })).body.error, /no está entre las de tu clase/);
  await as.player('PUT', url, { toLevel: 2, subclass: { index: 'evocation' } });
  await as.player('PUT', url, { toLevel: 2, spells: ['s1-1', 's1-2'] });
  assert.equal(JSON.stringify(row(id)), before, 'cerrar a mitad no cambia la ficha');
  const later = (await as.player('GET', url)).body.state;
  assert.equal(later.choices.subclass.name, 'Evocación');
  assert.deepEqual(later.choices.spells, ['s1-1', 's1-2']);
  assert.deepEqual(later.subclassFeatures.map(({ name }) => name), ['Esculpir conjuros']);
  assert.deepEqual(later.discarded, []);

  // Mientras tanto aprende uno de ellos por otro camino.
  const spells = JSON.parse(row(id).spells);
  spells.known.push({ index: 's1-1', name: 'Conjuro 1.1', level: 1 });
  db.prepare('UPDATE characters SET spells = ? WHERE id = ?').run(JSON.stringify(spells), id);
  const resumed = (await as.player('GET', url)).body.state;
  assert.deepEqual(resumed.choices.spells, ['s1-2']);
  assert.match(resumed.discarded.join(), /Ya conoces Conjuro 1.1/);
  assert.equal(resumed.choices.subclass.index, 'evocation');
  await as.player('PUT', url, { toLevel: 2, spells: resumed.choices.spells });
  await up(id);
  assert.equal(JSON.parse(row(id).subclass).index, 'evocation');
  assert.ok(JSON.parse(row(id).spells).prepared.includes('s1-2'));
  const next = (await as.player('GET', url)).body.state;
  assert.deepEqual([next.toLevel, next.choices.spells, next.options.subclasses], [3, [], []], 'el borrador siguiente empieza limpio');
}));

test('la comparación enseña solo lo que cambia y el nivel 5 iguala a quien llegó jugando', { timeout: 40000 }, () => table(async ({ as, hero, row, grant, db, campaignId, up }) => {
  await grant(5, 'Cayó el tirano');
  const id = hero('Brunilda', 'fighter');
  const plain = (await as.player('GET', `/characters/${id}/subida`)).body.state;
  assert.deepEqual(plain.changes.map(({ key }) => key), ['pg', 'dados', 'recurso-oleada']);
  assert.equal(plain.reason, 'Cayó el tirano');
  await up(id);
  await up(id, { subclass: { index: 'champion' } });
  const four = (await as.player('PUT', `/characters/${id}/subida`, { toLevel: 4, abilityIncreases: { con: 2 } })).body.state;
  const change = (state, key) => state.changes.find((entry) => entry.key === key);
  assert.equal(four.hp.gain, 6 + 3 + 3, 'la CON nueva también cuenta en los 3 niveles anteriores');
  assert.deepEqual([change(four, 'salvacion-con').before, change(four, 'salvacion-con').after], ['+4', '+5']);
  assert.ok(!change(four, 'competencia') && !change(four, 'salvacion-str'));
  assert.match((await as.player('POST', `/characters/${id}/subir-nivel`, { toLevel: 5 })).body.error, /Primero completa el nivel 4/);
  await up(id);
  const { gained } = await up(id);
  assert.deepEqual([change(gained, 'competencia').after, change(gained, 'ataques').after], ['+3', '2']);
  assert.equal(row(id).hp_max, 12 + 8 + 8 + 12 + 9);

  // El mago nuevo de esa mesa se crea a nivel 1 y recorre las mismas decisiones.
  const { id: fresh } = (await as.player('POST', '/characters', { name: 'Elda' })).body.character;
  await as.player('PUT', `/characters/${fresh}`, { campaign_id: campaignId, class_index: 'wizard', race_index: 'human', level: undefined, hp_max: 8, hp_current: 8, abilities: { str: 8, dex: 14, con: 14, int: 16, wis: 10, cha: 8 } });
  assert.equal((await as.player('PUT', `/characters/${fresh}`, { level: 5 })).status, 400);
  assert.equal((await as.player('PUT', `/characters/${fresh}`, { status: 'complete' })).status, 200);
  assert.equal(row(fresh).level, 1);
  await up(fresh, { subclass: { index: 'evocation' }, spells: ['s0-1', 's0-2', 's0-3', 's1-1', 's1-2', 's1-3', 's1-4', 's1-5', 's1-6', 's1-7', 's1-8'] });
  await up(fresh, { spells: ['s2-1', 's2-2'] });
  await up(fresh, { abilityIncreases: { int: 2 }, spells: ['s2-3', 's2-4', 's0-4'] });
  await up(fresh, { spells: ['s3-1', 's3-2'] });
  const mage = row(fresh);
  const book = JSON.parse(mage.spells);
  assert.equal(mage.hp_max, 8 + 6 * 4);
  assert.equal(JSON.parse(mage.abilities).int, 18);
  assert.deepEqual(book.slots, { 1: 4, 2: 3, 3: 2 });
  assert.equal(book.known.filter(({ level }) => level > 0).length, 14, '6 + 2 por nivel');
  assert.equal(book.known.filter(({ level }) => !level).length, 4);
  assert.equal(book.prepared.length, 9, 'INT 18 + nivel 5');
  assert.equal((await as.player('POST', `/characters/${fresh}/subir-nivel`, { toLevel: 6 })).status, 400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM level_drafts').get().n, 0);
}));

test('corregir una subida pasa por el DM, conserva la original y no duplica nada', { timeout: 40000 }, () => table(async ({ as, hero, row, grant, db, campaignId, up }) => {
  await grant(5);
  const id = hero('Elda', 'wizard', { hp: 8, spells: { known: [], prepared: [] } });
  const url = `/characters/${id}`;
  await up(id, { subclass: { index: 'evocation' }, spells: ['s1-1', 's1-2'] });
  await up(id, { spells: ['s2-1'] });
  await up(id, { abilityIncreases: { int: 2 } });
  await up(id, { spells: ['s3-1'] });
  const before = row(id);
  const history = () => as.player('GET', url).then(({ body }) => body.leveling.history);
  const four = (await history()).find(({ toLevel }) => toLevel === 4);
  const options = (await as.player('GET', `${url}/subidas/${four.id}`)).body;
  assert.deepEqual([options.toLevel, options.options.abilityPoints, options.choices.abilityIncreases], [4, 2, { int: 2 }]);
  assert.equal((await as.other('GET', `${url}/subidas/${four.id}`)).status, 403);

  const proposal = { levelupId: four.id, choices: { abilityIncreases: { con: 2 } } };
  const preview = (await as.player('POST', `${url}/correcciones`, { ...proposal, preview: true })).body.impact;
  assert.equal(preview.find(({ key }) => key === 'pg').after, String(before.hp_max + 5), 'un PG más por cada uno de sus 5 niveles');
  assert.equal((await as.player('POST', `${url}/correcciones`, proposal)).status, 400, 'hace falta el motivo');
  assert.match((await as.player('POST', `${url}/correcciones`, { levelupId: four.id, reason: 'x', choices: { hpMethod: 'tirada' } })).body.error, /ya no se puede tirar/);
  const proposed = await as.player('POST', `${url}/correcciones`, { ...proposal, reason: 'Me equivoqué al repartir' });
  assert.equal(proposed.status, 201, JSON.stringify(proposed.body));
  const correction = proposed.body.corrections[0];
  assert.equal(row(id).hp_max, before.hp_max, 'proponer no cambia nada');
  for (const who of ['player', 'other']) assert.equal((await as[who]('POST', `${url}/correcciones/${correction.id}/resolver`, { approve: true })).status, 403);
  assert.deepEqual((await as.other('GET', `/campaigns/${campaignId}/nivel`)).body.corrections, []);
  const [open] = (await as.dm('GET', `/campaigns/${campaignId}/nivel`)).body.corrections;
  assert.equal(open.impact.find(({ key }) => key === 'caracteristica-con').after, '16');

  const both = await Promise.all([1, 2].map(() => as.dm('POST', `${url}/correcciones/${correction.id}/resolver`, { approve: true })));
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
  const after = row(id);
  const abilities = JSON.parse(after.abilities);
  assert.deepEqual([after.level, after.hp_max, abilities.int, abilities.con], [5, before.hp_max + 5, 15, 16]);
  assert.deepEqual(JSON.parse(after.spells).known.map(({ index }) => index).sort(), ['s1-1', 's1-2', 's2-1', 's3-1']);
  assert.deepEqual(JSON.parse(after.wizard_data).abilityImprovements, { con: 2 });
  const entry = (await history()).find(({ toLevel }) => toLevel === 4);
  assert.deepEqual([entry.abilityIncreases, entry.original.abilityIncreases], [{ con: 2 }, { int: 2 }]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM character_levelups').get().n, 4);

  // Una segunda corrección parte de lo vigente; rechazarla deja la ficha igual.
  const two = (await history()).find(({ toLevel }) => toLevel === 2);
  const swap = { levelupId: two.id, choices: { spells: ['s1-3', 's1-2'] }, reason: 'Otro conjuro' };
  const second = (await as.player('POST', `${url}/correcciones`, swap)).body.corrections[0];
  assert.equal((await as.dm('POST', `${url}/correcciones/${second.id}/resolver`, { approve: false })).status, 200);
  assert.equal(row(id).spells, after.spells);
  const third = (await as.player('POST', `${url}/correcciones`, swap)).body.corrections[0];
  await as.dm('POST', `${url}/correcciones/${third.id}/resolver`, { approve: true });
  assert.deepEqual(JSON.parse(row(id).spells).known.map(({ index }) => index).sort(), ['s1-2', 's1-3', 's2-1', 's3-1']);
  assert.equal(row(id).hp_max, after.hp_max);
}));

test('el DM ve quién queda por subir, sin borradores, y explorar no gasta el hito', { timeout: 40000 }, () => table(async ({ server, as, dm, hero, row, grant, campaignId, up }) => {
  const id = hero('Brunilda', 'fighter');
  hero('Gor', 'fighter');
  const socket = await connectSocket(server, dm);
  await joinRoom(socket, campaignId);
  await grant(2, 'Rescataron al herrero');
  await as.player('PUT', `/characters/${id}/subida`, { toLevel: 2, hpMethod: 'fijo' });
  const progress = async () => (await as.dm('GET', `/campaigns/${campaignId}/nivel`)).body;
  const first = await progress();
  assert.equal(first.milestones[0].reason, 'Rescataron al herrero');
  assert.deepEqual(first.members.map(({ name, pending }) => [name, pending]), [['Brunilda', 1], ['Gor', 1]]);
  assert.ok(!JSON.stringify(first).match(/hpMethod|choices/));

  const sheet = JSON.stringify(row(id));
  const plan = (await as.player('PUT', `/characters/${id}/progresion`, { favourites: ['improved-critical'], simulation: { toLevel: 5, abilities: { 4: { str: 2 } } } })).body;
  assert.equal(plan.levels[2].subclassFeatures[0].favourite, true);
  assert.equal(plan.levels[2].subclassFeatures[0].automatic, false);
  assert.equal(plan.levels[1].features[0].automatic, true);
  assert.equal(plan.simulation.abilities.str, 18);
  assert.equal(plan.simulation.changes.find(({ key }) => key === 'pg').after, String(12 + 8 * 4));
  assert.equal((await as.player('PUT', `/characters/${id}/progresion`, { simulation: { toLevel: 21 } })).status, 400);
  assert.equal(JSON.stringify(row(id)), sheet, 'consultar no modifica la ficha');
  assert.equal((await as.player('GET', `/characters/${id}`)).body.leveling.preview.toLevel, 2, 'y el hito sigue pendiente');

  const news = waitForEvent(socket, 'campana:nivel');
  await up(id);
  await news; // el panel del DM se entera
  assert.deepEqual((await progress()).members.map(({ pending }) => pending), [0, 1]);
}));
