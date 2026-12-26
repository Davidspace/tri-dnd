// Ventaja o desventaja que la mesa no puede deducir sola: una buena idea, un
// rasgo narrado, una mala postura. La decide el DM (o la cuenta que juega en
// solitario), se anuncia en el chat y vale para la siguiente tirada de ataque,
// prueba o salvación del personaje. Un jugador no puede dársela a sí mismo.
import { db } from '../db.js';
import { characterEdge } from './rage.js';
import { notifyCombat, postSystemMessage } from './liveMap.js';

const MODES = { adv: 'ventaja', dis: 'desventaja' };

const isSolo = (campaignId) =>
  Boolean(db.prepare('SELECT solo_mode FROM campaigns WHERE id = ?').get(campaignId)?.solo_mode);
const reasonFor = (campaignId) => (isSolo(campaignId) ? 'ajuste propio' : 'decisión del DM');

/** Lo concedido y sin gastar, por personaje: { [id]: { mode, reason } }. */
export function rollGrants(campaignId) {
  const reason = reasonFor(campaignId);
  return Object.fromEntries(
    db.prepare('SELECT character_id, mode FROM roll_grants WHERE campaign_id = ?').all(campaignId)
      .map((row) => [row.character_id, { mode: row.mode, reason }])
  );
}

export function rollGrantFor(characterId) {
  const row = characterId
    ? db.prepare('SELECT campaign_id, mode FROM roll_grants WHERE character_id = ?').get(characterId)
    : null;
  return row ? { mode: row.mode, reason: reasonFor(row.campaign_id) } : null;
}

export function setRollGrant({ campaignId, characterId, mode, user, role }) {
  const character = db
    .prepare("SELECT id, name, user_id FROM characters WHERE id = ? AND campaign_id = ? AND kind = 'pj'")
    .get(characterId, campaignId);
  if (!character) return { error: 'Personaje no válido' };
  const solo = isSolo(campaignId);
  if (role !== 'dm' && !(solo && character.user_id === user.id)) {
    return { error: 'La ventaja y la desventaja las concede el DM' };
  }
  if (mode !== null && !Object.hasOwn(MODES, mode)) return { error: 'Ajuste no válido' };
  if ((rollGrantFor(character.id)?.mode ?? null) === mode) return { ok: true };
  if (mode) {
    db.prepare(
      `INSERT INTO roll_grants (character_id, campaign_id, mode) VALUES (?, ?, ?)
       ON CONFLICT(character_id) DO UPDATE SET campaign_id = excluded.campaign_id, mode = excluded.mode`
    ).run(character.id, campaignId, mode);
  } else {
    db.prepare('DELETE FROM roll_grants WHERE character_id = ?').run(character.id);
  }
  postSystemMessage(
    campaignId,
    !mode
      ? `Se retira el ajuste de la próxima tirada de ${character.name}.`
      : solo
        ? `${character.name} hará su próxima tirada con ${MODES[mode]} (ajuste propio).`
        : `El DM da ${MODES[mode]} a ${character.name} en su próxima tirada.`
  );
  notifyCombat(campaignId);
  return { ok: true };
}

/** Gasta lo concedido al tirar. Se avisa después, cuando la tirada ya ha salido. */
export function spendRollGrant(characterId) {
  const row = characterId
    ? db.prepare('DELETE FROM roll_grants WHERE character_id = ? RETURNING campaign_id, mode').get(characterId)
    : null;
  if (row) setImmediate(() => notifyCombat(row.campaign_id));
  return row?.mode ?? null;
}

function withGrant(character, ability, mode, helped) {
  const own = characterEdge(character, ability);
  const advantage = Boolean(own.advantage || helped || mode === 'adv');
  const disadvantage = Boolean(own.disadvantage || mode === 'dis');
  return { advantage, disadvantage, mode: advantage === disadvantage ? 'none' : advantage ? 'adv' : 'dis' };
}

/** Ventaja de una prueba o salvación que se tira AHORA: gasta lo concedido. */
export const takeRollEdge = (character, ability, { helped = false } = {}) =>
  withGrant(character, ability, spendRollGrant(character.id), helped);

/** Lo mismo sin gastarlo, para comprobar la tirada que manda el cliente. */
export const peekRollEdge = (character, ability) =>
  withGrant(character, ability, rollGrantFor(character.id)?.mode ?? null, false);
