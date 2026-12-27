// El servidor se corta a mitad de una jugada y vuelve a arrancar sobre los
// mismos datos (issue #154).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

async function setup(run) {
  let server = await startTestServer({ azar: 0.3 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    db.prepare("INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES ('wizard', 5, 3, 0, '[4,3,2,0,0,0,0,0,0]', '{}')").run();
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', 'hold-person', 'Inmovilizar persona', ?)").run(JSON.stringify({
      index: 'hold-person', name: 'Inmovilizar persona', level: 2, casting_time: '1 action', range: '60 feet', dc: { dc_type: { index: 'wis' }, dc_success: 'none' },
    }));
    const create = (name, classIndex, level, extra = {}) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,inventory,spells)
      SELECT id,?,?,?,?,90,90,12,'complete','pj','{"str":16,"dex":14,"int":16,"wis":10}',?,? FROM users WHERE username='jugadora'`)
      .run(campaignId, name, level, classIndex, JSON.stringify(extra.inventory ?? []), JSON.stringify(extra.spells ?? {})).lastInsertRowid);
    const env = {
      db, campaignId, create,
      get server() { return server; },
      join: async (cookie = player) => {
        const socket = await connectSocket(server, cookie);
        env.joined = await joinRoom(socket, campaignId);
        return socket;
      },
      dm, player,
      board: () => apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`),
      restart: async () => {
        await server.stop({ keepData: true });
        server = await startTestServer({ azar: 0.3, dataDir: server.dataDir });
      },
      fight: (id) => {
        const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(id).id;
        db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=?, enemy_ai_enabled=0 WHERE campaign_id=?').run(own, campaignId);
        db.prepare('UPDATE combatants SET action_used=0, bonus_used=0, attacks_left=0 WHERE id=?').run(own);
        return own;
      },
      messages: () => db.prepare('SELECT body FROM chat_messages ORDER BY id').all().map(({ body }) => body),
      left: () => db.prepare('SELECT COUNT(*) n FROM pending_work').get().n,
    };
    await run(env);
  } finally {
    db.close();
    await server.stop();
  }
}

test('un reinicio devuelve el conjuro sin resolver y la tirada pedida se puede repetir', { timeout: 60000 }, () => setup(async (env) => {
  const { db, campaignId, create, board, fight, join, restart, messages, left } = env;
  const mage = create('Elda', 'wizard', 5, { spells: { known: [{ index: 'hold-person', name: 'Inmovilizar persona', level: 2 }], prepared: ['hold-person'] } });
  const friend = create('Gor', 'fighter', 5);
  await board();
  db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(mage);
  db.prepare('UPDATE map_character_tokens SET x=26, y=29 WHERE character_id=?').run(friend);
  const own = fight(mage);
  let socket = await join();
  const waiting = waitForEvent(socket, 'tirada:pendiente');
  const cast = () => socket.emit('combate:lanzar-conjuro', { campaignId, characterId: mage, spellIndex: 'hold-person', slotLevel: 2, target: { kind: 'personaje', id: friend } }, () => {});
  cast();
  const old = await waiting;
  const spent = () => JSON.parse(db.prepare('SELECT spells FROM characters WHERE id=?').get(mage).spells).slotsUsed ?? {};
  assert.deepEqual(spent(), { 2: 1 });
  await restart();
  assert.deepEqual(spent(), {}, 'el espacio vuelve');
  assert.equal(db.prepare('SELECT action_used FROM combatants WHERE id=?').get(own).action_used, 0);
  assert.match(messages().at(-1), /Inmovilizar persona, de Elda, no llegó a resolverse.*lanzarlo otra vez/);
  assert.equal(left(), 0);
  socket = await join();
  assert.deepEqual(env.joined.pendingRolls, []);
  await assert.rejects(emitAck(socket, 'tirada:resolver', { campaignId, id: old.id }), /ya no está pendiente/);

  const dmSocket = await join(env.dm);
  const asked = waitForEvent(socket, 'tirada:pendiente');
  await emitAck(dmSocket, 'tirada:pedir', { campaignId, tipo: 'prueba', caracteristica: 'str', characterIds: [mage] });
  await asked;
  await restart();
  assert.match(messages().at(-1), /Quedó sin tirar .*\(Elda\)\. El DM puede pedirla de nuevo/);
  const count = messages().length;
  await restart();
  assert.equal(messages().length, count, 'otro reinicio no lo repite');
}));

test('tras un reinicio el daño de un impacto se cobra una sola vez', { timeout: 60000 }, () => setup(async (env) => {
  const { db, campaignId, create, board, fight, join, restart, messages, left } = env;
  const archer = create('Lia', 'fighter', 1, { inventory: [{ id: 'arco', name: 'Arco largo', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d8', damageType: 'piercing', weaponRange: 'Ranged', properties: [], range: { normal: 150, long: 600 } } }] });
  await board();
  db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(archer);
  fight(archer);
  const dragon = db.prepare('SELECT id, map_token_id FROM combatants WHERE primordial_parts IS NOT NULL').get();
  const hp = () => db.prepare('SELECT hp_current FROM combatants WHERE id=?').get(dragon.id).hp_current;
  const target = { kind: 'marcador', id: dragon.map_token_id };
  let socket = await join();
  const roll = { kind: 'attack', total: 40, advantage: 'none', crit: false, fumble: false, groups: [] };
  const hit = await emitAck(socket, 'combate:atacar', { campaignId, characterId: archer, weaponId: 'arco', target, manualAdvantage: 'none', roll });
  assert.equal(hit.hit, true, JSON.stringify(hit));
  const before = hp();
  await restart();
  assert.match(messages().at(-1), /El golpe de Lia sigue valiendo/);
  socket = await join();
  const damage = () => emitAck(socket, 'combate:danio', { campaignId, characterId: archer, weaponId: 'arco', target, attackId: hit.attackId, roll: { kind: 'damage', total: 5, groups: [] } });
  await damage();
  const after = hp();
  assert.ok(after < before);
  await assert.rejects(damage());
  await restart();
  assert.equal(hp(), after);
  assert.equal(left(), 0);
  await assert.rejects(emitAck(await join(), 'combate:atacar', { campaignId, characterId: archer, weaponId: 'arco', target, manualAdvantage: 'none', roll }), /acción/);
}));

test('un fallo ya tirado cuenta tras el reinicio y la iniciativa no deja el combate parado', { timeout: 60000 }, () => setup(async (env) => {
  const { db, campaignId, create, board, fight, join, restart, messages, left } = env;
  const gor = create('Gor', 'fighter', 11);
  await board();
  const own = fight(gor);
  const row = () => db.prepare('SELECT * FROM combatants WHERE id=?').get(own);
  let socket = await join();
  // Concentración fallida con Indomable ofrecido: el fallo vale.
  db.prepare("UPDATE combatants SET concentration_spell='Volar' WHERE id=?").run(own);
  let offer = waitForEvent(socket, 'tirada:pendiente');
  await emitAck(socket, 'combat:concentration-save', { campaignId, combatantId: own, dc: 40 });
  await offer;
  await restart();
  assert.equal(row().concentration_spell, null);
  // Muerte, igual.
  db.prepare('UPDATE characters SET hp_current=0 WHERE id=?').run(gor);
  db.prepare("UPDATE combatants SET death_state='dying', death_failures=0, death_save_round=NULL WHERE id=?").run(own);
  socket = await join();
  offer = waitForEvent(socket, 'tirada:pendiente');
  await emitAck(socket, 'combat:death-save', { campaignId, combatantId: own, d20: 5, roll: { total: 5, label: 'Salvación de muerte' } });
  await offer;
  await restart();
  assert.equal(row().death_failures, 1);
  assert.match(messages().at(-1), /lleva 1 de 3 fallos/);
  assert.equal(JSON.parse(db.prepare('SELECT class_resources FROM characters WHERE id=?').get(gor).class_resources).indomable, undefined);
  socket = await join();
  await assert.rejects(emitAck(socket, 'combat:death-save', { campaignId, combatantId: own, d20: 20, roll: { total: 20 } }), /Ya se ha tirado/);
  // Iniciativa.
  db.prepare("UPDATE characters SET hp_current=90 WHERE id=?").run(gor);
  db.prepare("UPDATE combatants SET death_state='normal' WHERE id=?").run(own);
  db.prepare('UPDATE game_tables SET combat_active=0, combat_turn_id=NULL WHERE campaign_id=?').run(campaignId);
  const dmSocket = await join(env.dm);
  offer = waitForEvent(socket, 'tirada:pendiente', ({ tipo }) => tipo === 'iniciativa');
  await emitAck(dmSocket, 'combat:toggle-mode', { campaignId });
  await offer;
  assert.equal(db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id=?').get(campaignId).combat_turn_id, null);
  await restart();
  assert.ok(db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id=?').get(campaignId).combat_turn_id);
  assert.match(messages().at(-1), /se han tirado solas y el combate empieza/);
  assert.equal(left(), 0);
}));
