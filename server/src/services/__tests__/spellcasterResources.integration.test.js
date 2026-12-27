// Mago, hechicero y druida (issues #49 y #51) y las salvaciones en las que un
// guerrero puede usar Indomable (issue #48), contra el servidor real.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { classResources, resourcesAfterRest } from '../../rules/classFeatures.js';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

const levels = [['wizard', 5, [4, 3, 2]], ['wizard', 12, [4, 3, 3, 3, 2, 1]], ['sorcerer', 5, [4, 3, 2]], ['druid', 5, [4, 3, 2]], ['fighter', 11, []]];

async function setup(run) {
  // Todos los d20 sacan un 7: las salvaciones fallan siempre.
  const server = await startTestServer({ azar: 0.3 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    // La escaramuza empieza en combate; aquí lo abre cada prueba.
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
    for (const [name, level, slots] of levels) {
      db.prepare("INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES (?, ?, 3, 0, ?, '{}')")
        .run(name, level, JSON.stringify(slots.length ? Array.from({ length: 9 }, (_, i) => slots[i] ?? 0) : []));
    }
    db.prepare("UPDATE users SET auto_rolls=1 WHERE username='jugadora'").run();
    const create = (name, classIndex, level, spells = {}) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,?,?,?,?,90,40,12,'complete','pj','{"int":16,"wis":16}',? FROM users WHERE username='jugadora'`)
      .run(campaignId, name, level, classIndex, JSON.stringify(spells)).lastInsertRowid);
    const as = (cookie) => (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    const asDm = as(dm);
    const asPlayer = as(player);
    const sheet = async (id) => (await asPlayer('GET', `/characters/${id}`)).body.character;
    const fight = (id) => {
      const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(id).id;
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(own, campaignId);
      db.prepare('UPDATE combatants SET action_used=0, bonus_used=0 WHERE id=?').run(own);
      return own;
    };
    await run({
      server, db, campaignId, create, dm, player, asDm, asPlayer, sheet, fight,
      board: () => asDm('GET', `/campaigns/${campaignId}/mapa-activo`),
      rest: (tipo) => asDm('POST', `/campaigns/${campaignId}/descanso`, { tipo }),
      use: (id, resource, choice = {}) => asPlayer('POST', `/characters/${id}/recursos`, { resource, amount: 1, ...choice }),
      left: async (id, key) => (await sheet(id)).class_resources.find((entry) => entry.key === key).left,
      used: async (id) => Object.fromEntries((await sheet(id)).spell_slots.map(({ level, total, used }) => [level, `${total - used}/${total}`])),
      last: () => db.prepare('SELECT body FROM chat_messages ORDER BY id DESC LIMIT 1').get().body,
    });
  } finally {
    db.close();
    await server.stop();
  }
}

test('usos por nivel y descanso de mago, hechicero y druida', () => {
  const max = (index, level) => classResources(index, level).map(({ max: top, unlimited }) => (unlimited ? 'sin límite' : top));
  assert.deepEqual([1, 2, 20].map((level) => max('sorcerer', level)), [[], [2], [20]]);
  assert.deepEqual([1, 2, 19].map((level) => max('druid', level)), [[], [2], [2]]);
  assert.equal(classResources('druid', 20)[0].unlimited, true);
  assert.deepEqual([1, 20].map((level) => max('wizard', level)), [[1], [1]]);
  assert.deepEqual(resourcesAfterRest('sorcerer', { hechiceria: 9 }, 'corto', 20), { hechiceria: 5 });
  assert.deepEqual(resourcesAfterRest('sorcerer', { hechiceria: 3 }, 'corto', 20), {});
  assert.deepEqual(resourcesAfterRest('sorcerer', { hechiceria: 3 }, 'corto', 19), { hechiceria: 3 });
  assert.deepEqual(resourcesAfterRest('druid', { 'forma-salvaje': 2 }, 'corto', 5), {});
});

test('la Recuperación arcana respeta el tope, el nivel 6 y su momento', { timeout: 40000 }, () => setup(async ({ db, create, rest, use, used, left, board, fight, asPlayer }) => {
  const mage = create('Elda', 'wizard', 5, { slotsUsed: { 1: 2, 2: 1, 3: 2 } });
  const recover = (slots, id = mage) => use(id, 'recuperacion-arcana', { slots });
  const rejects = async (slots, pattern, id) => {
    const answer = await recover(slots, id);
    assert.equal(answer.status, 400);
    assert.match(answer.body.error, pattern);
  };
  await rejects({ 1: 1 }, /descanso corto/);
  await rest('corto');
  await rejects({ 3: 2 }, /3 niveles como mucho/);
  await rejects({ 2: 2 }, /No tienes tantos/);
  await rejects({ 1: -1, 3: 1 }, /no válida/);
  await rejects({}, /Elige/);
  assert.deepEqual(await used(mage), { 1: '2/4', 2: '2/3', 3: '0/2' }, 'ningún rechazo toca los espacios');
  assert.equal((await recover({ 1: 1, 2: 1 })).status, 200);
  assert.deepEqual(await used(mage), { 1: '3/4', 2: '3/3', 3: '0/2' });
  assert.equal(await left(mage, 'recuperacion-arcana'), 0);
  await rejects({ 1: 1 }, /descanso largo/);
  await rest('corto');
  assert.equal(await left(mage, 'recuperacion-arcana'), 0, 'otro descanso corto no la devuelve');
  await rest('largo');
  assert.equal(await left(mage, 'recuperacion-arcana'), 1);

  const archmage = create('Sorn', 'wizard', 12, { slotsUsed: { 1: 1, 6: 1 } });
  await rest('corto');
  await rejects({ 6: 1 }, /nivel 6 o más/, archmage);
  // Guardar la ficha no devuelve nada, y un combate cierra la ocasión.
  await asPlayer('PUT', `/characters/${archmage}`, { spells: { known: [], prepared: [], slotsUsed: {} } });
  assert.deepEqual((await used(archmage))[6], '0/1');
  await board();
  fight(archmage);
  await rejects({ 1: 1 }, /no en combate/, archmage);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM characters WHERE id=?').get(archmage).n, 1);
}));

test('los puntos de hechicería se cambian por espacios sin gastar a medias', { timeout: 40000 }, () => setup(async ({ server, campaignId, player, create, rest, use, used, left, board, fight, asPlayer, last }) => {
  const sorcerer = create('Vael', 'sorcerer', 5, { slotsUsed: { 3: 1 } });
  const create3 = () => use(sorcerer, 'hechiceria', { option: 'crear', level: 3 });
  assert.equal((await create3()).status, 200);
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[3]], [0, '2/2'], 'llena el gastado');
  assert.match(last(), /gasta 5 puntos de hechicería y crea un espacio de conjuro de nivel 3/);
  const denied = await create3();
  assert.equal(denied.status, 400);
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[3]], [0, '2/2']);

  // A cero puntos se saca de un espacio, y nunca por encima del máximo.
  assert.equal((await use(sorcerer, 'hechiceria', { option: 'convertir', level: 2 })).status, 200);
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[2]], [2, '2/3']);
  assert.equal((await use(sorcerer, 'hechiceria', { option: 'crear', level: 1 })).status, 200);
  assert.equal((await used(sorcerer))[1], '5/5', 'con todos llenos, el creado se añade');
  await asPlayer('PUT', `/characters/${sorcerer}`, { spells: { known: [], prepared: [], slotsExtra: { 5: 9 } } });
  assert.deepEqual(await used(sorcerer), { 1: '5/5', 2: '2/3', 3: '2/2' }, 'la ficha no se inventa espacios');
  for (const level of [6, 9, 0]) assert.equal((await use(sorcerer, 'hechiceria', { option: 'crear', level })).status, 400);
  await rest('largo');
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[1]], [5, '4/4'], 'el creado se va con el descanso largo');
  assert.equal((await use(sorcerer, 'hechiceria', { option: 'convertir', level: 1 })).status, 400, 'reserva llena');
  assert.equal((await use(sorcerer, 'hechiceria', { amount: 2 })).status, 200, 'Metamagia, narrada');
  assert.equal(await left(sorcerer, 'hechiceria'), 3);

  // En combate cuesta la acción adicional, y si no la hay no se gasta nada.
  await board();
  fight(sorcerer);
  const socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const swap = (choice) => emitAck(socket, 'combate:recurso-clase', { campaignId, characterId: sorcerer, resource: 'hechiceria', ...choice });
  await swap({ option: 'convertir', level: 1 });
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[1]], [4, '3/4']);
  await assert.rejects(swap({ option: 'crear', level: 1 }), /acción adicional/);
  assert.deepEqual([await left(sorcerer, 'hechiceria'), (await used(sorcerer))[1]], [4, '3/4']);
}));

test('la forma salvaje gasta acción y uso, y no toca la ficha', { timeout: 40000 }, () => setup(async ({ server, db, campaignId, player, create, rest, left, board, fight, last }) => {
  const druid = create('Bruma', 'druid', 5);
  await board();
  const own = fight(druid);
  const socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const change = () => emitAck(socket, 'combate:recurso-clase', { campaignId, characterId: druid, resource: 'forma-salvaje' });
  const before = db.prepare('SELECT hp_current, ac, abilities FROM characters WHERE id=?').get(druid);
  await change();
  assert.match(last(), /Forma salvaje.*2 h como mucho.*los lleva la mesa/);
  assert.equal(db.prepare('SELECT action_used FROM combatants WHERE id=?').get(own).action_used, 1);
  assert.deepEqual(db.prepare('SELECT hp_current, ac, abilities FROM characters WHERE id=?').get(druid), before);
  await assert.rejects(change(), /acción/);
  assert.equal(await left(druid, 'forma-salvaje'), 1, 'sin acción no se gasta');
  fight(druid);
  await change();
  fight(druid);
  await assert.rejects(change(), /descanso corto/);
  db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
  await rest('corto');
  assert.equal(await left(druid, 'forma-salvaje'), 2);
}));

test('Indomable se ofrece en concentración, terreno, fluidos y muerte', { timeout: 60000 }, () => setup(async ({ server, db, campaignId, player, asPlayer, create, left, board, fight }) => {
  const gor = create('Gor', 'fighter', 11);
  await board();
  db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(gor);
  const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(gor).id;
  const token = db.prepare('SELECT t.map_id, t.room_id, r.floor_id FROM map_character_tokens t JOIN map_rooms r ON r.id=t.room_id WHERE t.character_id=?').get(gor);
  let socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const refill = () => db.prepare("UPDATE characters SET class_resources='{}', hp_current=90 WHERE id=?").run(gor);
  const offered = () => waitForEvent(socket, 'tirada:pendiente', ({ tipo }) => tipo === 'indomable');
  const answer = (id, rechazar) => emitAck(socket, 'tirada:resolver', { campaignId, id, rechazar });
  const until = async (check, what) => {
    for (let i = 0; i < 60; i += 1) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(`No llegó: ${what}. Últimos mensajes: ${db.prepare('SELECT body FROM chat_messages ORDER BY id DESC LIMIT 4').all().map(({ body }) => body).join(' | ')}`);
  };
  const row = () => db.prepare('SELECT * FROM combatants WHERE id=?').get(own);
  const hp = () => db.prepare('SELECT hp_current FROM characters WHERE id=?').get(gor).hp_current;

  // Concentración: se mantiene mientras decide, y se pierde al fallar otra vez.
  const focus = () => db.prepare("UPDATE combatants SET concentration_spell='Volar' WHERE id=?").run(own);
  const save = () => emitAck(socket, 'combat:concentration-save', { campaignId, combatantId: own, dc: 40 });
  focus();
  let offer = offered();
  await save();
  let { id } = await offer;
  assert.equal(row().concentration_spell, 'Volar');
  assert.equal(await left(gor, 'indomable'), 1, 'ofrecerla no la gasta');
  await answer(id, true);
  await until(() => !row().concentration_spell, 'perder la concentración');
  assert.equal(await left(gor, 'indomable'), 1, 'guardarla tampoco');
  focus();
  offer = offered();
  await save();
  await answer((await offer).id);
  await until(() => !row().concentration_spell, 'perderla tras repetir');
  assert.equal(await left(gor, 'indomable'), 0);
  // Reconectar no la devuelve.
  socket.disconnect();
  socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  focus();
  await save();
  assert.equal(row().concentration_spell, null, 'sin usos se resuelve en el acto');
  assert.equal(await left(gor, 'indomable'), 0);

  // Terreno: el daño espera a la decisión y se aplica una sola vez.
  const cells = [];
  for (let x = 20; x <= 28; x += 1) for (let y = 25; y <= 33; y += 1) cells.push({ floorId: token.floor_id, x, y });
  db.prepare(`INSERT INTO combat_zones (campaign_id,map_id,name,cells,trigger_timing,save_ability,save_dc,damage_dice,damage_type,expires_round)
    VALUES (?,?,'Brasas',?,'enter','cha',40,'2d4','fire',99)`).run(campaignId, token.map_id, JSON.stringify(cells));
  const step = async (x) => {
    const moved = await asPlayer('POST', `/campaigns/${campaignId}/mapa-activo/personajes/${gor}/mover`, { x, y: 29 });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
  };
  refill();
  offer = offered();
  await step(25);
  ({ id } = await offer);
  assert.equal(hp(), 90, 'todavía no quema');
  await answer(id);
  await until(() => hp() < 90, 'el daño de la zona');
  assert.equal(await left(gor, 'indomable'), 0);
  db.prepare('DELETE FROM combat_zones').run();

  // Fluidos, igual.
  const room = db.prepare('SELECT * FROM map_rooms WHERE id=?').get(token.room_id);
  db.prepare('UPDATE map_rooms SET fluid_cells=? WHERE id=?').run(JSON.stringify(cells.map(({ x, y }) => [x - room.x, y - room.y, 'veneno'])), room.id);
  db.prepare('UPDATE maps SET fluid_effects=? WHERE id=?').run(JSON.stringify({ veneno: { saveAbility: 'cha', saveDc: 30, damageDice: '2d4', damageType: 'poison' } }), token.map_id);
  refill();
  offer = offered();
  await step(24);
  ({ id } = await offer);
  assert.equal(hp(), 90);
  await answer(id);
  await until(() => hp() < 90, 'el daño del fluido');
  const burnt = hp();
  assert.equal(await left(gor, 'indomable'), 0);

  // Muerte: el fallo no cuenta hasta decidir, y no se puede tirar dos veces.
  const dying = () => {
    refill();
    db.prepare('UPDATE characters SET hp_current=0 WHERE id=?').run(gor);
    fight(gor);
    db.prepare("UPDATE combatants SET death_state='dying', death_successes=0, death_failures=0, death_save_round=NULL WHERE id=?").run(own);
  };
  const death = () => emitAck(socket, 'combat:death-save', { campaignId, combatantId: own, d20: 5, roll: { total: 5, label: 'Salvación de muerte' } });
  assert.ok(burnt < 90);
  dying();
  offer = offered();
  assert.equal((await death()).outcome, 'pendiente');
  ({ id } = await offer);
  assert.equal(row().death_failures, 0);
  await assert.rejects(death(), /Ya se ha tirado/);
  await answer(id, true);
  await until(() => row().death_failures === 1, 'el fallo');
  assert.equal(await left(gor, 'indomable'), 1);
  dying();
  offer = offered();
  await death();
  await answer((await offer).id);
  await until(() => row().death_failures === 1, 'la nueva tirada');
  assert.equal(await left(gor, 'indomable'), 0);
}));
