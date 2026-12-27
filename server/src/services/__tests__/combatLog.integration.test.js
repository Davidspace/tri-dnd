// El registro guarda ronda y desglose: al recargar se lee lo mismo, en orden,
// y lo privado no está (issue #87).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, collect, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

test('impacto, fallo y media salvación se distinguen igual en directo y tras recargar', { timeout: 40000 }, async () => {
  const server = await startTestServer({ azar: 0.6 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('monsters', 'salamandra', 'Salamandra', ?)").run(JSON.stringify({ index: 'salamandra', dexterity: 30, damage_resistances: ['fire'] }));
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', 'llama', 'Llama', ?)").run(JSON.stringify({
      index: 'llama', name: 'Llama', level: 1, casting_time: '1 action', range: '60 feet', dc: { dc_type: { index: 'dex' }, dc_success: 'half' },
      damage: { damage_type: { index: 'fire' }, damage_at_slot_level: { 1: '3d6' } },
    }));
    db.prepare("INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES ('wizard', 3, 2, 0, '[4,2,0,0,0,0,0,0,0]', '{}')").run();
    const id = Number(db.prepare(`INSERT INTO characters (user_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,'Elda',3,'wizard',30,30,12,'complete','pj','{"int":16}',? FROM users WHERE username='jugadora'`)
      .run(JSON.stringify({ known: [{ index: 'llama', name: 'Llama', level: 1 }], prepared: ['llama'] })).lastInsertRowid);
    const { id: campaignId } = (await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'paso-del-cuervo', characterId: id })).body.campaign;
    // La aventura nace en solitario: aquí la dirige otra persona.
    const director = db.prepare("SELECT id FROM users WHERE username='direccion'").get().id;
    db.prepare('UPDATE campaigns SET solo_mode=0, dm_user_id=? WHERE id=?').run(director, campaignId);
    db.prepare("UPDATE campaign_members SET role='jugador' WHERE campaign_id=?").run(campaignId);
    db.prepare("INSERT INTO campaign_members (campaign_id, user_id, role) VALUES (?, ?, 'dm')").run(campaignId, director);
    const enemy = db.prepare("SELECT * FROM map_tokens WHERE kind='enemigo' ORDER BY id").get();
    db.prepare('UPDATE map_character_tokens SET x=1, y=7, room_id=? WHERE character_id=?').run(enemy.room_id, id);
    db.prepare("UPDATE map_tokens SET x=2, y=7, hidden=0, monster_index='salamandra' WHERE id=?").run(enemy.id);
    db.prepare("UPDATE combatants SET hp_current=60, hp_max=60, hp_temp=1, ac=12, monster_index='salamandra' WHERE map_token_id=?").run(enemy.id);
    const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(id).id;
    const turn = (round) => {
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=?, combat_round=?, enemy_ai_enabled=0 WHERE campaign_id=?').run(own, round, campaignId);
      db.prepare('UPDATE combatants SET action_used=0, bonus_used=0, attacks_left=0 WHERE id=?').run(own);
    };
    const target = { kind: 'marcador', id: enemy.id };
    const socket = await connectSocket(server, player);
    await joinRoom(socket, campaignId);
    const live = collect(socket, 'chat:new');
    const attack = (total) => emitAck(socket, 'combate:atacar', { campaignId, characterId: id, weaponId: 'desarmado', target, roll: { kind: 'attack', total, advantage: 'none' } });

    turn(1);
    assert.equal((await attack(4)).hit, false);
    turn(2);
    const hit = await attack(16);
    await emitAck(socket, 'combate:danio', { campaignId, characterId: id, weaponId: 'desarmado', target, attackId: hit.attackId, roll: { kind: 'damage', total: 3 } });
    turn(3);
    await emitAck(socket, 'combate:lanzar-conjuro', { campaignId, characterId: id, spellIndex: 'llama', slotLevel: 1, target });
    const dmSocket = await connectSocket(server, dm);
    const dmLog = await joinRoom(dmSocket, campaignId);
    await emitAck(dmSocket, 'roll:send', { campaignId, hidden: true, roll: { label: 'Secreta', formula: '1d20', total: 9, groups: [], modifier: 0 } });
    await emitAck(socket, 'roll:send', { campaignId, roll: { label: 'Percepción', formula: '1d20', total: 9, groups: [], modifier: 0 } });

    const again = (await joinRoom(await connectSocket(server, player), campaignId)).messages;
    const ids = live.map((message) => message.id);
    const strip = ({ reactions, ...message }) => message;
    assert.deepEqual(again.filter((message) => ids.includes(message.id)).map(strip), live.map(strip), 'recargar no cambia nada');
    assert.deepEqual([...new Set(live.map(({ round }) => round))], [1, 2, 3]);
    assert.ok(!JSON.stringify(again).includes('Secreta'));
    assert.ok(JSON.stringify((await joinRoom(await connectSocket(server, dm), campaignId)).messages).includes('Secreta'));
    assert.ok(dmLog.messages.length);

    const attacks = live.filter(({ body }) => body.outcome?.tipo === 'ataque').map(({ body }) => body.outcome.resultado);
    assert.deepEqual(attacks, ['falla', 'impacta']);
    const [blow, flame] = live.map(({ detail }) => detail).filter(Boolean);
    assert.equal(blow.ronda, 2);
    assert.equal(blow.final, 3);
    assert.equal(blow.absorbido, true, 'no dice cuántos PG temporales tenía');
    const rolled = live.find(({ body, round }) => round === 3 && body.kind === 'damage').body.total;
    assert.equal(flame.mitad, true);
    assert.deepEqual(flame.componentes, [{ tipo: 'fire', tirado: Math.floor(rolled / 2), aplicado: Math.floor(Math.floor(rolled / 2) / 2), ajuste: 'resistance' }]);
    assert.equal(flame.final, flame.componentes[0].aplicado);

    // Una criatura oculta ataca: la mesa ve los dados, no quién ni desde dónde (#86).
    const seen = collect(socket, 'combat:visual');
    const directed = collect(dmSocket, 'combat:visual');
    const before = live.length;
    const strike = { campaignId, tokenId: enemy.id, actionName: 'Ataque manual', manualMelee: true, target: { kind: 'personaje', id } };
    const lunge = () => emitAck(dmSocket, 'combate:atacar-marcador', { ...strike, roll: { kind: 'attack', total: 25, advantage: 'none', label: 'Ataque de Salamandra', actorName: 'Salamandra' } });
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
    db.prepare("UPDATE map_tokens SET hidden=1, name='Salamandra' WHERE id=?").run(enemy.id);
    const { attackId } = await lunge();
    await emitAck(dmSocket, 'combate:danio-marcador', { ...strike, attackId, roll: { kind: 'damage', total: 2, label: 'Daño de Salamandra', actorName: 'Salamandra' } });
    await emitAck(socket, 'roll:send', { campaignId, roll: { label: 'Fin', formula: '1d20', total: 9, groups: [], modifier: 0 } });
    assert.deepEqual(seen.map(({ type }) => type), ['hit', 'damage']);
    assert.ok(!JSON.stringify([seen, live.slice(before)]).match(/Salamandra|mapTokenId|projectile/));
    assert.equal(directed[0].from.mapTokenId, enemy.id, 'quien dirige sí lo sabe');
    db.prepare('UPDATE map_tokens SET hidden=0 WHERE id=?').run(enemy.id);
    await lunge();
    await emitAck(socket, 'roll:send', { campaignId, roll: { label: 'Fin', formula: '1d20', total: 9, groups: [], modifier: 0 } });
    assert.equal(seen.at(-1).from.mapTokenId, enemy.id);
  } finally {
    db.close();
    await server.stop();
  }
});
