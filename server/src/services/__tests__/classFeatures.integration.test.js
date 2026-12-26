// Furia, ki, Inspiración bárdica, Canalizar divinidad e Imposición de manos.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { classResources, inspirationDie, rageDamage, resourcesAfterRest, unarmedStrike } from '../../rules/classFeatures.js';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

const uses = (index, key, levels, abilities) => levels.map((level) => {
  const entry = classResources(index, level, {}, abilities).find((resource) => resource.key === key);
  return entry ? entry.unlimited ? 'sin límite' : entry.max : 0;
});

test('máximos de cada recurso en sus niveles frontera, según el SRD 5.1', () => {
  assert.deepEqual(uses('barbarian', 'furia', [1, 2, 3, 5, 6, 11, 12, 16, 17, 19, 20]), [2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 'sin límite']);
  assert.deepEqual([1, 8, 9, 15, 16].map(rageDamage), [2, 2, 3, 3, 4]);
  assert.deepEqual(uses('monk', 'ki', [1, 2, 20]), [0, 2, 20]);
  assert.deepEqual([[8, 1], [10, 1], [12, 1], [16, 3], [20, 5]].map(([cha]) => uses('bard', 'inspiracion', [1], { cha })[0]), [1, 1, 1, 3, 5]);
  assert.deepEqual([4, 5, 9, 10, 14, 15].map(inspirationDie), [6, 8, 8, 10, 10, 12]);
  assert.deepEqual(uses('cleric', 'canalizar', [1, 2, 5, 6, 17, 18]), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual(uses('paladin', 'canalizar', [2, 3, 20]), [0, 1, 1]);
  assert.deepEqual(uses('paladin', 'imposicion', [1, 3, 20]), [5, 15, 100]);
  assert.deepEqual(classResources('custom:3', 20), []);
  assert.deepEqual(classResources(null, 1), []);
});

test('cada descanso devuelve lo suyo', () => {
  assert.deepEqual(resourcesAfterRest('barbarian', { furia: 2 }, 'corto', 5), { furia: 2 });
  assert.deepEqual(resourcesAfterRest('monk', { ki: 3 }, 'corto', 5), {});
  assert.deepEqual(resourcesAfterRest('bard', { inspiracion: 2 }, 'corto', 4), { inspiracion: 2 });
  assert.deepEqual(resourcesAfterRest('bard', { inspiracion: 2 }, 'corto', 5), {});
  assert.deepEqual(resourcesAfterRest('paladin', { canalizar: 1, imposicion: 9 }, 'corto', 5), { imposicion: 9 });
  assert.deepEqual(resourcesAfterRest('paladin', { imposicion: 9 }, 'largo', 5), {});
});

test('Artes marciales: dado y Destreza solo sin armadura ni escudo', () => {
  const abilities = { str: 10, dex: 16 };
  assert.deepEqual([1, 5, 11, 17].map((level) => unarmedStrike({ classIndex: 'monk', level, abilities }).die), ['1d4', '1d6', '1d8', '1d10']);
  assert.equal(unarmedStrike({ classIndex: 'monk', level: 1, abilities }).modifier, 3);
  assert.deepEqual(unarmedStrike({ classIndex: 'monk', level: 1, abilities, armored: true }), { modifier: 0, die: null, flat: 1 });
  assert.deepEqual(unarmedStrike({ classIndex: 'fighter', level: 20, abilities }), { modifier: 0, die: null, flat: 1 });
});

async function setup(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    const create = (name, classIndex, level, hp = 20) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,inventory)
      SELECT id,?,?,?,?,40,?,14,30,'complete','pj','{"str":14,"dex":16,"wis":14,"cha":16}','[]' FROM users WHERE username='jugadora'`)
      .run(campaignId, name, level, classIndex, hp).lastInsertRowid);
    const socket = await connectSocket(server, player);
    const combatant = (id) => db.prepare('SELECT * FROM combatants WHERE character_id=?').get(id);
    const api = (cookie) => (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    await run({
      server, db, campaignId, create, socket, combatant, dm, asDm: api(dm), asPlayer: api(player),
      seat: async (positions) => {
        await api(dm)('GET', `/campaigns/${campaignId}/mapa-activo`);
        for (const [id, x, y] of positions) db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?').run(x, y, id);
        await joinRoom(socket, campaignId);
      },
      turn: (id) => {
        db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(combatant(id).id, campaignId);
        db.prepare('UPDATE combatants SET action_used=0, bonus_used=0, attacks_left=0, attacked=0, flurry_left=0, stance=NULL, dashed=0 WHERE character_id=?').run(id);
      },
      use: (characterId, resource, extra) => emitAck(socket, 'combate:recurso-clase', { campaignId, characterId, resource, ...extra }),
      spent: (id) => JSON.parse(db.prepare('SELECT class_resources AS r FROM characters WHERE id=?').get(id).r),
      last: () => db.prepare("SELECT body FROM chat_messages WHERE type='system' ORDER BY id DESC LIMIT 1").get().body,
    });
  } finally {
    db.close();
    await server.stop();
  }
}

test('la furia gasta la acción adicional, se deja, cae con el personaje y vuelve al descansar', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, combatant, spent } = t;
  const kra = t.create('Kra', 'barbarian', 1);
  await t.seat([[kra, 24, 29]]);
  turn(kra);
  await use(kra, 'furia');
  assert.match(t.last(), /Kra entra en furia.*\+2 al daño/);
  assert.deepEqual([combatant(kra).raging, combatant(kra).bonus_used, combatant(kra).action_used], [10, 1, 0]);
  await assert.rejects(use(kra, 'furia'), /Ya estás en furia/);
  await assert.rejects(use(kra, 'furia', { option: 'terminar' }), /Ya has usado tu acción adicional/);
  turn(kra);
  await use(kra, 'furia', { option: 'terminar' });
  assert.equal(combatant(kra).raging, 0);
  assert.deepEqual(spent(kra), { furia: 1 }, 'dejarla no gasta otro uso');
  await assert.rejects(use(kra, 'furia'), /Ya has usado tu acción adicional/);
  assert.deepEqual(spent(kra), { furia: 1 }, 'un intento inválido no gasta');
  turn(kra);
  await use(kra, 'furia');
  await t.asPlayer('PUT', `/characters/${kra}`, { hp_current: 0 });
  assert.equal(combatant(kra).raging, 0, 'a 0 PG se acaba');
  await t.asPlayer('PUT', `/characters/${kra}`, { hp_current: 9 });
  turn(kra);
  await assert.rejects(use(kra, 'furia'), /descanso largo/);
  await t.asDm('POST', `/campaigns/${t.campaignId}/descanso`, { tipo: 'corto' });
  assert.deepEqual(spent(kra), { furia: 2 });
  await t.asDm('POST', `/campaigns/${t.campaignId}/descanso`, { tipo: 'largo' });
  assert.deepEqual(spent(kra), {});
  db.prepare('UPDATE characters SET level=20 WHERE id=?').run(kra);
  turn(kra);
  await use(kra, 'furia');
  assert.deepEqual(spent(kra), {}, 'a nivel 20 no se agota');
}));

test('el ki paga técnicas y puntos sueltos, y la Ráfaga exige atacar antes', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, combatant, spent } = t;
  const lin = t.create('Lin', 'monk', 5);
  const inventory = [{ id: 'baston', name: 'Bastón', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d6', damageType: 'bludgeoning', weaponRange: 'Melee', properties: [] } }];
  db.prepare('UPDATE characters SET inventory=? WHERE id=?').run(JSON.stringify(inventory), lin);
  const foe = Number(db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y) SELECT room_id,'enemigo','Muñeco',25,29 FROM map_tokens LIMIT 1").run().lastInsertRowid);
  await t.seat([[lin, 24, 29]]);
  assert.equal((await t.asPlayer('GET', `/characters/${lin}`)).body.character.unarmed.die, '1d6');
  turn(lin);
  await assert.rejects(use(lin, 'ki', { option: 'rafaga' }), /Primero tienes que atacar/);
  const hit = (weaponId) => emitAck(t.socket, 'combate:atacar', {
    campaignId: t.campaignId, characterId: lin, weaponId, target: { kind: 'marcador', id: foe }, manualAdvantage: 'none',
    roll: { kind: 'attack', total: 3, advantage: 'none', crit: false, fumble: false, groups: [] },
  });
  await hit('baston');
  await assert.rejects(use(lin, 'ki', { option: 'rafaga' }), /Termina antes los ataques/);
  await hit('baston');
  await use(lin, 'ki', { option: 'rafaga' });
  await assert.rejects(hit('baston'), /solo con golpes desarmados/);
  await hit('desarmado');
  await hit('desarmado');
  await assert.rejects(hit('desarmado'), /Ya has usado tu acción/);
  assert.deepEqual(spent(lin), { ki: 1 });
  turn(lin);
  await use(lin, 'ki', { option: 'defensa' });
  assert.deepEqual([combatant(lin).stance, combatant(lin).action_used, combatant(lin).bonus_used], ['esquivar', 0, 1]);
  await assert.rejects(use(lin, 'ki', { option: 'paso-correr' }), /acción adicional/);
  turn(lin);
  await use(lin, 'ki', { option: 'paso-correr' });
  assert.equal(combatant(lin).dashed, 1);
  await assert.rejects(use(lin, 'ki', { amount: 3 }), /Solo te quedan 2/);
  await use(lin, 'ki', { amount: 2 });
  assert.match(t.last(), /gasta 2 puntos de ki\. El efecto lo resuelve el DM/);
  await assert.rejects(use(lin, 'ki', { amount: 1 }), /descanso corto/);
  for (const amount of [0, -1, 1.5, '2']) await assert.rejects(use(lin, 'ki', { amount }), /Cantidad no válida/);
  await t.asDm('POST', `/campaigns/${t.campaignId}/descanso`, { tipo: 'corto' });
  assert.deepEqual(spent(lin), {});
}));

test('la inspiración llega a un aliado que oye, una sola a la vez, y se tira una vez', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, spent } = t;
  const bardo = t.create('Vero', 'bard', 5);
  const ally = t.create('Teo', 'fighter', 1);
  const far = t.create('Lejos', 'fighter', 1);
  await t.seat([[bardo, 24, 29], [ally, 24, 25], [far, 24, 10]]);
  const die = (id) => db.prepare('SELECT inspiration_die AS d FROM characters WHERE id=?').get(id).d;
  turn(bardo);
  await assert.rejects(use(bardo, 'inspiracion', { targetId: bardo }), /otra persona/);
  await assert.rejects(use(bardo, 'inspiracion', { targetId: far }), /más de 60 pies/);
  await assert.rejects(use(bardo, 'inspiracion', { targetId: 9999 }), /tu grupo/);
  db.prepare(`UPDATE combatants SET conditions='["ensordecido"]' WHERE character_id=?`).run(ally);
  await assert.rejects(use(bardo, 'inspiracion', { targetId: ally }), /no puede oírte/);
  db.prepare("UPDATE combatants SET conditions='[]' WHERE character_id=?").run(ally);
  await use(bardo, 'inspiracion', { targetId: ally });
  assert.equal(die(ally), 8);
  turn(bardo);
  await assert.rejects(use(bardo, 'inspiracion', { targetId: ally }), /ya tiene un dado/);
  assert.deepEqual(spent(bardo), { inspiracion: 1 });
  const { total } = await use(ally, 'inspiracion-recibida');
  assert.ok(total >= 1 && total <= 8);
  await assert.rejects(use(ally, 'inspiracion-recibida'), /No tienes un dado/);
  await t.asPlayer('PUT', `/characters/${ally}`, { inspiration_die: 12, class_resources: '{}' });
  assert.equal(die(ally), null, 'la ficha no se lo puede poner');
}));

test('la reserva del paladín cura lo justo y nunca baja de cero; canalizar gasta la acción', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, combatant, spent } = t;
  const paladin = t.create('Bran', 'paladin', 3);
  const hurt = t.create('Teo', 'fighter', 1, 0);
  const cleric = t.create('Sol', 'cleric', 5);
  await t.seat([[paladin, 24, 29], [hurt, 25, 29], [cleric, 24, 20]]);
  const hp = (id) => db.prepare('SELECT hp_current AS hp FROM characters WHERE id=?').get(id).hp;
  turn(paladin);
  await assert.rejects(use(paladin, 'imposicion', { amount: 16, targetId: hurt }), /Solo quedan 15/);
  await assert.rejects(use(paladin, 'imposicion', { amount: 3, targetId: cleric }), /más de 5 pies/);
  await use(paladin, 'imposicion', { amount: 7, targetId: hurt });
  assert.equal(hp(hurt), 7);
  assert.equal(combatant(hurt).death_state, 'normal');
  const pool = async () => (await t.asPlayer('GET', `/characters/${paladin}`)).body.character.class_resources.find(({ key }) => key === 'imposicion').left;
  assert.equal(await pool(), 8);
  await assert.rejects(use(paladin, 'canalizar'), /Ya has usado tu acción/);
  turn(paladin);
  db.prepare('UPDATE characters SET hp_current=38 WHERE id=?').run(hurt);
  await use(paladin, 'imposicion', { amount: 8, targetId: hurt });
  assert.deepEqual([hp(hurt), await pool()], [40, 6], 'solo gasta lo que cura');
  turn(paladin);
  await assert.rejects(use(paladin, 'imposicion', { amount: 2, targetId: hurt }), /ya tiene todos/);
  await use(paladin, 'imposicion', { option: 'purgar', targetId: hurt });
  assert.equal(await pool(), 1);
  turn(paladin);
  await assert.rejects(use(paladin, 'imposicion', { option: 'purgar', targetId: hurt }), /Solo quedan 1/);
  await use(paladin, 'canalizar');
  assert.match(t.last(), /Bran canaliza divinidad \(CD 13\)/);

  turn(cleric);
  await assert.rejects(use(cleric, 'canalizar'), /Elige qué efecto/);
  await use(cleric, 'canalizar', { option: 'expulsar' });
  assert.match(t.last(), /Expulsar muertos vivientes \(CD 13\)/);
  assert.equal(combatant(cleric).action_used, 1);
  turn(cleric);
  await assert.rejects(use(cleric, 'canalizar', { option: 'dominio' }), /descanso corto/);
  await t.asDm('POST', `/campaigns/${t.campaignId}/descanso`, { tipo: 'corto' });
  assert.deepEqual([spent(cleric), spent(paladin)], [{}, { imposicion: 14 }]);
}));

test('desde la ficha, permisos, dos pestañas a la vez y subir de nivel', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, spent } = t;
  const kra = t.create('Kra', 'barbarian', 2);
  const url = `/characters/${kra}/recursos`;
  const other = await registerUser(t.server.baseUrl, { username: 'ajena' });
  assert.equal((await apiFetch(t.server.baseUrl, other, 'POST', `/api${url}`, { resource: 'furia', amount: 1 })).status, 403);
  const first = await t.asPlayer('POST', url, { resource: 'furia', amount: 1 });
  assert.equal(first.status, 200, first.body.error);
  assert.equal(first.body.character.class_resources[0].left, 1);
  assert.equal((await t.asPlayer('POST', url, { resource: 'ki', amount: 1 })).status, 400);

  // Queda un uso y lo piden dos a la vez: solo uno lo consigue.
  const both = await Promise.all([1, 2].map(() => t.asPlayer('POST', url, { resource: 'furia', amount: 1 })));
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 400]);
  assert.deepEqual(spent(kra), { furia: 2 });

  // Al subir de nivel el máximo crece y lo gastado se conserva.
  db.prepare('UPDATE characters SET level=3 WHERE id=?').run(kra);
  assert.equal((await t.asPlayer('GET', `/characters/${kra}`)).body.character.class_resources[0].left, 1);

  await t.seat([[kra, 24, 29]]);
  turn(kra);
  assert.match((await t.asPlayer('POST', url, { resource: 'furia', amount: 1 })).body.error, /úsalo desde la mesa/);
  await use(kra, 'furia');
  assert.deepEqual(spent(kra), { furia: 3 });
}));

test('la furia se aplica sola: daño, resistencias, ventaja en Fuerza y duración', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, combatant } = t;
  const kra = t.create('Kra', 'barbarian', 9);
  const teo = t.create('Teo', 'fighter', 1);
  const axe = { id: 'hacha', name: 'Hacha', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d12', damageType: 'slashing', weaponRange: 'Melee', properties: [] } };
  const bow = { id: 'daga', name: 'Daga', qty: 1, slot: 'mano-secundaria', weapon: { damageDice: '1d4', damageType: 'piercing', weaponRange: 'Melee', properties: ['finesse'] } };
  const wear = (items) => db.prepare('UPDATE characters SET inventory=?, hp_current=40 WHERE id=?').run(JSON.stringify(items), kra);
  wear([axe, bow]);
  const foe = Number(db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y) SELECT room_id,'enemigo','Muñeco',25,29 FROM map_tokens LIMIT 1").run().lastInsertRowid);
  await t.seat([[kra, 24, 29], [teo, 24, 28]]);
  const boss = await connectSocket(t.server, t.dm);
  await joinRoom(boss, t.campaignId);
  const sheet = async () => (await t.asPlayer('GET', `/characters/${kra}`)).body.character;
  const hp = () => db.prepare('SELECT hp_current AS hp FROM characters WHERE id=?').get(kra).hp;
  const roll = (kind, total) => ({ kind, total, advantage: 'none', crit: false, fumble: false, groups: [] });
  const hurt = async (type) => {
    wear(JSON.parse(db.prepare('SELECT inventory AS i FROM characters WHERE id=?').get(kra).i));
    db.prepare('UPDATE combatants SET action_used=0 WHERE campaign_id=?').run(t.campaignId);
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(t.campaignId);
    const target = { kind: 'personaje', id: kra };
    const { attackId } = await emitAck(boss, 'combate:atacar-marcador', { campaignId: t.campaignId, tokenId: foe, target, actionName: 'Golpe', reach: 1, manualAdvantage: 'none', roll: roll('attack', 30) });
    await emitAck(boss, 'combate:danio-marcador', { campaignId: t.campaignId, tokenId: foe, target, actionName: 'Golpe', attackId, components: [{ amount: 11, type }], roll: roll('damage', 11) });
    db.prepare('UPDATE game_tables SET combat_active=1 WHERE campaign_id=?').run(t.campaignId);
    return 40 - hp();
  };
  const strengthDice = async () => {
    await emitAck(boss, 'tirada:pedir', { campaignId: t.campaignId, characterIds: [kra], tipo: 'salvacion', caracteristica: 'str', cd: 10 }).catch((error) => assert.fail(error.message));
    for (let i = 0; i < 60; i += 1) {
      const row = db.prepare("SELECT id, body FROM chat_messages WHERE type='roll' AND body LIKE '%Fuerza%' ORDER BY id DESC LIMIT 1").get();
      if (row && row.id !== strengthDice.last) { strengthDice.last = row.id; return JSON.parse(row.body); }
      const pending = db.prepare('SELECT 1').get() && boss.pendientes?.shift();
      if (pending) await emitAck(boss, 'tirada:resolver', { campaignId: t.campaignId, id: pending.id }).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return assert.fail('la salvación no se tiró');
  };
  boss.pendientes = [];
  boss.on('tirada:pendiente', (pending) => boss.pendientes.push(pending));

  assert.deepEqual([(await sheet()).raging, (await sheet()).rage_bonus], [false, 0]);
  assert.equal(await hurt('slashing'), 11);
  assert.equal((await strengthDice()).advantage, 'none');
  turn(kra);
  await use(kra, 'furia');
  assert.deepEqual([(await sheet()).raging, (await sheet()).rage_bonus, (await sheet()).unarmed.flat], [true, 3, 6]);
  for (const type of ['slashing', 'piercing', 'bludgeoning']) assert.equal(await hurt(type), 5, type);
  assert.equal(await hurt('fire'), 11, 'el fuego quema igual');
  assert.equal((await strengthDice()).advantage, 'adv');
  db.prepare(`UPDATE characters SET spells='{"known":[{"index":"x","name":"X","level":0}],"prepared":["x"]}' WHERE id=?`).run(kra);
  assert.match((await t.asPlayer('POST', `/characters/${kra}/lanzar`, { spellIndex: 'x' })).body.error, /No puedes lanzar conjuros en furia/);

  // Con armadura pesada sigue la furia, sin beneficios.
  wear([axe, { id: 'cota', name: 'Cota', qty: 1, slot: 'armadura', armor: { category: 'Heavy', base: 16 } }]);
  assert.deepEqual([combatant(kra).raging > 0, (await sheet()).raging, await hurt('slashing')], [true, false, 11]);
  wear([axe, bow]);

  // Pasa turno tras haber sufrido daño: aguanta. El siguiente, sin nada, se apaga.
  const endTurn = async () => {
    turn(kra);
    await emitAck(t.socket, 'combat:end-turn', { campaignId: t.campaignId });
    db.prepare('UPDATE game_tables SET combat_active=1 WHERE campaign_id=?').run(t.campaignId);
  };
  await endTurn();
  assert.ok(combatant(kra).raging > 0);
  await endTurn();
  assert.equal(combatant(kra).raging, 0);
  assert.ok(db.prepare("SELECT 1 FROM chat_messages WHERE body LIKE 'La furia de Kra se apaga: no ha atacado%'").get());

  // Atacar a un enemigo la mantiene; a un compañero, no.
  const strike = (target) => emitAck(t.socket, 'combate:atacar', { campaignId: t.campaignId, characterId: kra, weaponId: 'hacha', target, manualAdvantage: 'none', roll: roll('attack', 3) });
  turn(kra);
  await use(kra, 'furia');
  await strike({ kind: 'personaje', id: teo });
  assert.equal(combatant(kra).rage_fed, 0);
  await strike({ kind: 'marcador', id: foe });
  assert.equal(combatant(kra).rage_fed, 1);
  await emitAck(t.socket, 'combat:end-turn', { campaignId: t.campaignId });
  assert.ok(combatant(kra).raging > 0);
  boss.close();
}));

test('la furia dura diez rondas y desde nivel 15 aguanta sin pelear', { timeout: 40000 }, () => setup(async (t) => {
  const { db, use, turn, combatant } = t;
  const kra = t.create('Kra', 'barbarian', 15);
  await t.seat([[kra, 24, 29]]);
  db.prepare("DELETE FROM combatants WHERE campaign_id=? AND kind != 'pj'").run(t.campaignId);
  turn(kra);
  await use(kra, 'furia');
  for (let round = 1; round < 10; round += 1) {
    await emitAck(t.socket, 'combat:end-turn', { campaignId: t.campaignId });
    assert.equal(combatant(kra).raging, 10 - round);
  }
  await emitAck(t.socket, 'combat:end-turn', { campaignId: t.campaignId });
  assert.equal(combatant(kra).raging, 0);
  assert.ok(db.prepare("SELECT 1 FROM chat_messages WHERE body LIKE '%ha pasado un minuto%'").get());
}));
