// Inconsciente, estable, muerto y recuperado: cada estado se distingue y el de
// muerte dura más que el combate (issue #84).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

test('solo la muerte sobrevive al combate, a la recarga y al descanso', { timeout: 40000 }, async () => {
  const server = await startTestServer({ azar: 0.3 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const { id: campaignId } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    const create = (name) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities)
      SELECT id,?,?,3,'fighter',20,20,12,'complete','pj','{"con":14}' FROM users WHERE username='direccion'`).run(campaignId, name).lastInsertRowid);
    const [dead, stable, dying] = ['Muerta', 'Estable', 'Agonizante'].map(create);
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    const socket = await connectSocket(server, dm);
    let combat = (await joinRoom(socket, campaignId)).combat;
    const of = (id) => combat.combatants.find((entry) => entry.characterId === id);
    const read = async () => {
      socket.emit('room:leave', { campaignId });
      combat = (await joinRoom(socket, campaignId)).combat;
      return Object.fromEntries([dead, stable, dying].map((id) => [id, of(id)?.deathState]));
    };
    for (const id of [dead, stable, dying]) await emitAck(socket, 'combat:update', { campaignId, combatantId: of(id).id, hpCurrent: 0 });
    assert.deepEqual(Object.values(await read()), ['dying', 'dying', 'dying']);
    const save = async (id, d20, times) => {
      for (let round = 1; round <= times; round += 1) {
        db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=?, combat_round=? WHERE campaign_id=?').run(of(id).id, round * 10, campaignId);
        await emitAck(socket, 'combat:death-save', { campaignId, combatantId: of(id).id, d20, roll: { total: d20 } });
      }
    };
    await save(dead, 5, 3);
    await save(stable, 12, 3);
    assert.deepEqual(await read(), { [dead]: 'dead', [stable]: 'stable', [dying]: 'dying' });

    // Al terminar el combate se vacía el tracker; al volver a entrar, igual.
    await emitAck(socket, 'combat:end', { campaignId, result: 'neutral' });
    assert.equal(db.prepare('SELECT COUNT(*) n FROM combatants WHERE character_id IS NOT NULL').get().n, 0);
    await emitAck(socket, 'combat:add-party', { campaignId });
    assert.deepEqual(await read(), { [dead]: 'dead', [stable]: 'stable', [dying]: 'dying' });

    const spend = await apiFetch(server.baseUrl, dm, 'POST', `/api/characters/${dead}/dados-de-golpe`, { rolls: [5] });
    assert.equal(spend.status, 400);
    assert.match(spend.body.error, /ha muerto/);
    await apiFetch(server.baseUrl, dm, 'POST', `/api/campaigns/${campaignId}/descanso`, { tipo: 'largo' });
    const hp = (id) => db.prepare('SELECT hp_current, death_state FROM characters WHERE id=?').get(id);
    assert.deepEqual([dead, stable, dying].map(hp), [
      { hp_current: 0, death_state: 'dead' }, { hp_current: 20, death_state: 'normal' }, { hp_current: 20, death_state: 'normal' },
    ]);
    // El DM puede devolverlo a la vida, y la marca desaparece.
    await emitAck(socket, 'combat:update', { campaignId, combatantId: of(dead).id, hpCurrent: 1 });
    assert.deepEqual(hp(dead), { hp_current: 1, death_state: 'normal' });
    assert.deepEqual((await read())[dead], 'normal');
  } finally {
    db.close();
    await server.stop();
  }
});
