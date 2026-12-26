// La ventaja que la mesa no deduce la concede el DM; un jugador no se la pone solo.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

const d20 = (total, advantage = 'none') => ({ kind: 'attack', total, advantage, crit: false, fumble: false, groups: [] });

async function table(options, run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  const sockets = [];
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const owner = options.withDm ? 'jugadora' : 'direccion';
    const insert = (name, campaign = null) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,inventory)
      SELECT id,?,?,5,'fighter',40,40,14,30,'complete','pj','{"str":14,"dex":14,"wis":10}','[]' FROM users WHERE username=?`).run(campaign, name, owner).lastInsertRowid);
    // En solitario la mesa nace con el personaje ya elegido
    const lone = options.withDm ? null : insert('Kra');
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns',
      { campaignType: 'escaramuza', presetId: 'primordial', characterId: lone ?? undefined, ...options })).body.campaign;
    let player = dm;
    if (options.withDm) {
      player = await registerUser(server.baseUrl, { username: 'jugadora' });
      await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    }
    const kra = lone ?? insert('Kra', campaignId);
    const teo = lone ? null : insert('Teo', campaignId);
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
    const place = db.prepare('SELECT * FROM map_character_tokens WHERE character_id=?').get(kra);
    const marker = (kind, extra = {}) => Number(db.prepare(`INSERT INTO map_tokens (room_id,kind,name,x,y,skill,dc,hidden) VALUES (?,?,'Cosa',?,?,?,?,0)`)
      .run(place.room_id, kind, place.x, place.y, extra.skill ?? null, extra.dc ?? null).lastInsertRowid);
    const connect = async (cookie) => {
      const socket = await connectSocket(server, cookie);
      sockets.push(socket);
      const joined = await joinRoom(socket, campaignId);
      return { socket, joined, send: (event, data) => emitAck(socket, event, { campaignId, ...data }) };
    };
    await run({
      db, campaignId, kra, teo, marker, connect, dm, player,
      granted: () => db.prepare('SELECT character_id AS id, mode FROM roll_grants ORDER BY character_id').all(),
      last: () => db.prepare("SELECT body FROM chat_messages WHERE type='system' ORDER BY id DESC LIMIT 1").get().body,
      api: (cookie, method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body),
    });
  } finally {
    sockets.forEach((socket) => socket.close());
    db.close();
    await server.stop();
  }
}

test('el DM concede, el jugador no, y se gasta en la siguiente tirada', { timeout: 40000 }, () => table({ withDm: true }, async (t) => {
  const boss = await t.connect(t.dm);
  const pc = await t.connect(t.player);
  const grant = (who, id, modo) => who.send('tirada:conceder', { characterId: id, modo });
  const foe = t.marker('enemigo');
  const attack = (advantage, extra = {}) => pc.send('combate:atacar', {
    characterId: t.kra, weaponId: 'desarmado', target: { kind: 'marcador', id: foe }, roll: d20(30, advantage), ...extra,
  });

  // Ponérsela uno mismo: ni pidiéndola ni mandando la tirada ya hecha.
  await assert.rejects(grant(pc, t.kra, 'adv'), /las concede el DM/);
  await assert.rejects(attack('adv', { manualAdvantage: 'adv' }), /vuelve a tirar/);
  assert.deepEqual(t.granted(), []);
  await assert.rejects(grant(boss, t.kra, 'triple'), /no válido/);
  await assert.rejects(grant(boss, 99999, 'adv'), /Personaje no válido/);

  const seen = new Promise((resolve) => pc.socket.on('combat:state', (state) => state.rollGrants[t.kra] && resolve(state.rollGrants)));
  await grant(boss, t.kra, 'adv');
  assert.deepEqual(await seen, { [t.kra]: { mode: 'adv', reason: 'decisión del DM' } });
  assert.match(t.last(), /El DM da ventaja a Kra en su próxima tirada/);

  // Con ventaja concedida la tirada normal ya no vale, y un intento fallido no la gasta.
  await assert.rejects(attack('none'), /vuelve a tirar/);
  assert.equal(t.granted().length, 1);
  const hit = await attack('adv');
  assert.deepEqual(hit.effects.advantageReasons, ['decisión del DM']);
  assert.deepEqual(t.granted(), [], 'se gasta con el ataque');
  await attack('none');

  // Se anula con la causa contraria, y también se gasta.
  await grant(boss, t.kra, 'dis');
  t.db.prepare(`INSERT INTO combatants (campaign_id,name,kind,map_token_id,hp_current,hp_max,conditions) VALUES (?,'Cosa','enemigo',?,50,50,'["cegado"]')`).run(t.campaignId, foe);
  await attack('none');
  assert.deepEqual(t.granted(), []);

  // Retirarla.
  await grant(boss, t.teo, 'adv');
  await grant(boss, t.teo, null);
  assert.deepEqual(t.granted(), []);
  assert.match(t.last(), /Se retira el ajuste de la próxima tirada de Teo/);
}));

test('vale para pruebas, salvaciones, buscar trampas e interactuar', { timeout: 40000 }, () => table({ withDm: true }, async (t) => {
  const boss = await t.connect(t.dm);
  const pc = await t.connect(t.player);
  const grant = (modo) => boss.send('tirada:conceder', { characterId: t.kra, modo });
  const rolls = [];
  pc.socket.on('chat:new', (message) => message.type === 'roll' && rolls.push(typeof message.body === 'string' ? JSON.parse(message.body) : message.body));
  pc.socket.on('tirada:pendiente', (pending) => pc.socket.emit('tirada:resolver', { campaignId: t.campaignId, id: pending.id }, () => {}));
  const next = async () => {
    for (let i = 0; i < 80 && !rolls.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    return rolls.shift();
  };
  for (const [tipo, modo] of [['prueba', 'adv'], ['salvacion', 'dis']]) {
    await grant(modo);
    await boss.send('tirada:pedir', { characterIds: [t.kra], tipo, caracteristica: 'dex' });
    assert.equal((await next()).advantage, modo, tipo);
    assert.deepEqual(t.granted(), []);
  }

  await grant('dis');
  await pc.send('percepcion:buscar', { characterId: t.kra });
  const found = await next();
  const [die] = found.groups[0].results;
  assert.deepEqual([found.advantage, die.rolls.length, die.kept], ['dis', 2, Math.min(...die.rolls)]);

  const lever = t.marker('objeto', { skill: 'athletics', dc: 10 });
  const pull = (advantage) => t.api(t.player, 'POST', `/campaigns/${t.campaignId}/marcadores/${lever}/interactuar`, { characterId: t.kra, roll: { total: 15, advantage } });
  assert.match((await pull('adv')).body.error, /vuelve a tirar/);
  assert.equal((await pull('none')).body.success, true);
  await grant('adv');
  assert.match((await pull('none')).body.error, /vuelve a tirar/);
  assert.equal((await pull('adv')).body.success, true);
  assert.deepEqual(t.granted(), []);
}));

test('en solitario la ajusta quien juega y se anuncia', { timeout: 40000 }, () => table({}, async (t) => {
  const pc = await t.connect(t.player);
  await pc.send('tirada:conceder', { characterId: t.kra, modo: 'adv' });
  assert.match(t.last(), /Kra hará su próxima tirada con ventaja \(ajuste propio\)/);
  const again = await t.connect(t.player);
  assert.deepEqual(again.joined.combat.rollGrants, { [t.kra]: { mode: 'adv', reason: 'ajuste propio' } });
  const foe = t.marker('enemigo');
  await pc.send('combate:atacar', { characterId: t.kra, weaponId: 'desarmado', target: { kind: 'marcador', id: foe }, roll: d20(30, 'adv') });
  assert.deepEqual(t.granted(), []);
}));
