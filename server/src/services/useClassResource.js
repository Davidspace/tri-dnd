// Usar un recurso de clase, desde el tablero o desde la ficha. La mesa resuelve
// lo que es economía de turno o números; el resto lo anuncia y lo decide el DM.
import { db } from '../db.js';
import { SLOT_COST, hasUses, inspirationDie, rageDamage } from '../rules/classFeatures.js';
import { abilityModifier, proficiencyBonus } from '../rules/abilities.js';
import { getActiveMapId } from './mapLibrary.js';
import { gridDistance } from './combatGeometry.js';
import { applyHealing, healingBlock, vitalsOf } from './healing.js';
import { startRage } from './rage.js';
import { regainResource, resourcesFor, spendResource } from './classResources.js';
import { createSlot, planRecovery, spendSlot } from './spellSlots.js';
import { notifyCampaignMap, notifyCharacter, notifyCombat, postRollMessage, postSystemMessage } from './liveMap.js';
import { buildServerDamageRoll } from './serverDice.js';
import { tryActionSurge, tryFlurry, trySpecialAction, trySpendAction, trySpendBonus } from './turnEconomy.js';

const fail = (error) => ({ ok: false, error });
const characterRow = (id) => db.prepare("SELECT * FROM characters WHERE id = ? AND kind = 'pj'").get(id);
const combatantOf = (character) => db
  .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?").get(character.campaign_id, character.id);
const activeCombat = (campaignId) => Boolean(db.prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_active);

function tokenOf(character) {
  return db.prepare(
    `SELECT t.x, t.y, t.altitude, r.floor_id FROM map_character_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE t.map_id = ? AND t.character_id = ?`
  ).get(getActiveMapId(character.campaign_id) ?? 0, character.id);
}

/** Destinatario del mismo grupo y a distancia, si los dos están en el tablero. */
function ally(character, targetId, feet, { self = false } = {}) {
  const target = characterRow(Number(targetId));
  if (!target || !character.campaign_id || target.campaign_id !== character.campaign_id) return fail('Elige a alguien de tu grupo');
  if (target.id === character.id) return self ? { ok: true, target } : fail('Tiene que ser otra persona');
  const [from, to] = [tokenOf(character), tokenOf(target)];
  if (from && to) {
    if (from.floor_id !== to.floor_id || gridDistance(from, to) * 5 > feet) return fail(`${target.name} está a más de ${feet} pies`);
  } else if (activeCombat(character.campaign_id)) return fail(`${target.name} no está en el tablero`);
  return { ok: true, target };
}

const say = (character, userId, text) => {
  if (character.campaign_id) postSystemMessage(character.campaign_id, `${character.name} ${text}`, { userId });
};
const POINTS = { ki: 'de ki', hechiceria: 'de hechicería' };
const points = (amount, key = 'ki') => `${amount} ${amount === 1 ? 'punto' : 'puntos'} ${POINTS[key]}`;

// Cada uso valida y cobra el turno en `pay`; si todo va bien se gastan `amount`
// usos y después corre `apply`. Nada se descuenta de un intento inválido.
const USES = {
  'segundo-aliento': ({ character, entry, userId }) => {
    const target = { kind: 'personaje', name: character.name, character };
    const block = character.hp_current <= 0 ? 'Estás inconsciente y no puedes actuar' : healingBlock(character.campaign_id, target);
    if (block) return fail(block);
    return {
      pay: () => trySpendBonus(character.campaign_id, character.id),
      apply: () => {
        const { roll } = buildServerDamageRoll({ components: [{ dice: `1d10 + ${character.level}` }], label: entry.label, actorName: character.name });
        if (character.campaign_id) postRollMessage(character.campaign_id, roll, { userId });
        const { healed } = applyHealing(character.campaign_id, target, roll.total);
        say(character, userId, `usa ${entry.label} y recupera ${healed} PG.`);
        return { healed };
      },
    };
  },

  oleada: ({ character, entry, userId }) => ({
    pay: () => tryActionSurge(character.campaign_id, character.id),
    apply: () => say(character, userId, `usa ${entry.label}: tiene otra acción este turno.`),
  }),

  furia: ({ character, userId }) => {
    const combatant = combatantOf(character);
    if (combatant?.raging) return fail('Ya estás en furia');
    return {
      pay: () => trySpendBonus(character.campaign_id, character.id),
      apply: () => {
        if (combatant) {
          startRage(combatant.id);
          // No se puede concentrar en un conjuro estando en furia.
          db.prepare('UPDATE combatants SET concentration_spell = NULL WHERE id = ?').run(combatant.id);
        }
        say(character, userId, `entra en furia. Durante 1 minuto, si no lleva armadura pesada: ventaja en pruebas y salvaciones de Fuerza, +${rageDamage(character.level)} al daño cuerpo a cuerpo con Fuerza y mitad de daño contundente, cortante y perforante.`);
      },
    };
  },

  ki: ({ character, option, amount, userId }) => {
    const special = { defensa: 'esquivar', 'paso-correr': 'correr', 'paso-destrabarse': 'destrabarse' }[option];
    if (special) {
      const combatant = combatantOf(character);
      if (!combatant || !activeCombat(character.campaign_id)) return fail('La mesa está en modo libre. No hay turnos que gastar.');
      const text = { esquivar: 'se prepara para esquivar', correr: 'corre', destrabarse: 'se destraba' }[special];
      return {
        amount: 1,
        pay: () => trySpecialAction(character.campaign_id, combatant.id, special, { bonus: true }),
        apply: () => say(character, userId, `gasta 1 punto de ki y ${text} como acción adicional.`),
      };
    }
    if (option === 'rafaga') {
      return {
        amount: 1,
        pay: () => tryFlurry(character.campaign_id, character.id),
        apply: () => say(character, userId, 'gasta 1 punto de ki: Ráfaga de golpes, dos golpes desarmados más.'),
      };
    }
    return option ? fail('Esa técnica no existe') : narrated({ character, amount, userId, text: `gasta ${points(amount)}` });
  },

  hechiceria: ({ character, entry, option, amount, level, userId }) => {
    if (!option) return narrated({ character, amount, userId, text: `gasta ${points(amount, 'hechiceria')}` });
    const choice = { crear: entry.exchange.create, convertir: entry.exchange.convert }[option]?.find((each) => each.level === level);
    if (!choice) return fail(option === 'crear' && !SLOT_COST[level] ? 'Solo se crean espacios de nivel 1 a 5' : 'No puedes hacer eso con tus espacios');
    if (choice.reason) return fail(choice.reason);
    const pay = () => trySpendBonus(character.campaign_id, character.id);
    return option === 'crear'
      ? {
        amount: choice.points, pay,
        apply: () => {
          createSlot(character, level);
          say(character, userId, `gasta ${points(choice.points, 'hechiceria')} y crea un espacio de conjuro de nivel ${level}.`);
        },
      }
      : {
        amount: 0, pay,
        apply: () => {
          spendSlot(character.id, level);
          regainResource(character.id, 'hechiceria', choice.points);
          say(character, userId, `convierte un espacio de nivel ${level} en ${points(choice.points, 'hechiceria')}.`);
        },
      };
  },

  'recuperacion-arcana': ({ character, entry, slots, userId }) => {
    if (entry.recover.reason) return fail(entry.recover.reason);
    const plan = planRecovery(character, slots, entry.recover.budget);
    if (plan.error) return fail(plan.error);
    return {
      pay: () => ({ ok: true }),
      apply: () => {
        plan.apply();
        say(character, userId, `usa Recuperación arcana y recupera ${plan.picks.map(({ level, count }) => `${count} ${count === 1 ? 'espacio' : 'espacios'} de nivel ${level}`).join(', ')}.`);
      },
    };
  },

  'forma-salvaje': ({ character, entry, userId }) => ({
    pay: () => trySpendAction(character.campaign_id, character.id),
    apply: () => say(character, userId, `usa ${entry.label} y se convierte en una bestia durante ${Math.floor(character.level / 2)} h como mucho. Sus datos los lleva la mesa.`),
  }),

  inspiracion: ({ character, targetId, userId }) => {
    const found = ally(character, targetId, 60);
    if (!found.ok) return found;
    const { target } = found;
    const conditions = JSON.parse(combatantOf(target)?.conditions || '[]');
    if (conditions.includes('ensordecido')) return fail(`${target.name} no puede oírte`);
    if (target.inspiration_die) return fail(`${target.name} ya tiene un dado de inspiración`);
    const die = inspirationDie(character.level);
    return {
      pay: () => trySpendBonus(character.campaign_id, character.id),
      apply: () => {
        db.prepare('UPDATE characters SET inspiration_die = ? WHERE id = ?').run(die, target.id);
        notifyCharacter(character.campaign_id, target.id);
        say(character, userId, `inspira a ${target.name}: 1d${die} para sumarlo a un ataque, prueba o salvación.`);
      },
    };
  },

  canalizar: ({ character, entry, option, userId }) => {
    const chosen = entry.options.find(({ key }) => key === option);
    if (entry.options.length && !chosen) return fail('Elige qué efecto canalizas');
    const dc = 8 + proficiencyBonus(character.level)
      + abilityModifier(JSON.parse(character.abilities || '{}')[character.class_index === 'paladin' ? 'cha' : 'wis'] ?? 10);
    return {
      pay: () => trySpendAction(character.campaign_id, character.id),
      apply: () => say(character, userId, `canaliza divinidad${chosen ? `: ${chosen.label}` : ''} (CD ${dc}). ${chosen?.key === 'expulsar' ? chosen.hint : 'El efecto lo resuelve el DM.'}`),
    };
  },

  imposicion: ({ character, entry, option, amount, targetId, userId }) => {
    const found = ally(character, targetId, 5, { self: true });
    if (!found.ok) return found;
    const target = { kind: 'personaje', name: found.target.name, character: found.target };
    const own = found.target.id === character.id;
    if (option === 'purgar') {
      return {
        amount: 5,
        pay: () => trySpendAction(character.campaign_id, character.id),
        apply: () => say(character, userId, `gasta 5 PG de su reserva para quitar${own ? 'se' : ''} una enfermedad o un veneno${own ? '' : ` a ${target.name}`}. Lo resuelve el DM.`),
      };
    }
    const block = healingBlock(character.campaign_id, target);
    if (block) return fail(block);
    if (!hasUses(entry, amount)) return fail(`Solo quedan ${entry.left} PG en tu reserva`);
    // No se malgasta: de la reserva sale lo que de verdad se cura.
    const { hp, max } = vitalsOf(character.campaign_id, target);
    const healing = Math.min(amount, max - Math.max(0, hp));
    return {
      amount: healing,
      pay: () => trySpendAction(character.campaign_id, character.id),
      apply: () => {
        const { healed, revived } = applyHealing(character.campaign_id, target, healing);
        notifyCharacter(character.campaign_id, found.target.id);
        say(character, userId, own ? `se impone las manos y recupera ${healed} PG.`
          : `impone las manos sobre ${target.name} y le devuelve ${healed} PG.${revived ? ` ${target.name} recupera el conocimiento.` : ''}`);
        return { healed };
      },
    };
  },
};

function narrated({ character, amount, userId, text }) {
  return { amount, pay: () => ({ ok: true }), apply: () => say(character, userId, `${text}. El efecto lo resuelve el DM.`) };
}

/**
 * @param option efecto elegido. 'narrado' descuenta y nada más, para jugar sin
 *   tablero: con un combate en marcha se usa desde la mesa.
 * @param amount puntos que gasta un recurso con reserva.
 */
export function useClassResource(userId, { characterId, resource, option = null, amount = 1, targetId = null, level = null, slots = null }) {
  return db.transaction(() => {
    const character = characterRow(characterId);
    const entry = character && resourcesFor(character).find(({ key }) => key === resource);
    if (!entry) return fail('Tu personaje no tiene ese recurso');
    if (!Number.isInteger(amount) || amount < 1 || (amount > 1 && !entry.pool)) return fail('Cantidad no válida');
    // Convertir un espacio da puntos: vale con la reserva a cero.
    if (option !== 'convertir' && !hasUses(entry)) return fail(`Ya has usado ${entry.label}. Vuelve con un descanso ${entry.rest}.`);

    let use;
    if (option === 'narrado') {
      if (character.campaign_id && activeCombat(character.campaign_id) && combatantOf(character) && resource !== 'indomable') {
        return fail('Hay un combate en marcha: úsalo desde la mesa');
      }
      use = narrated({ character, amount, userId, text: POINTS[resource] ? `gasta ${points(amount, resource)}` : `usa ${entry.label}${entry.pool ? ` (${amount})` : ''}` });
    } else {
      if (!USES[resource]) return fail('Se ofrece solo cuando hace falta');
      use = USES[resource]({ character, entry, option, amount, targetId, level, slots, userId });
    }
    if (use.error) return use;
    const cost = use.amount ?? 1;
    if (cost && !hasUses(entry, cost)) return fail(resource === 'imposicion' ? `Solo quedan ${entry.left} PG en tu reserva` : `Solo te quedan ${entry.left}`);

    const paid = use.pay();
    if (!paid.ok) return fail(paid.error);
    if (cost) spendResource(character.id, resource, cost);
    const result = use.apply() ?? {};
    refresh(character);
    return { ok: true, ...result };
  })();
}

/** Deja la furia por voluntad propia: gasta la acción adicional, no un uso. */
export function endRage(userId, characterId) {
  const character = characterRow(characterId);
  const combatant = character && combatantOf(character);
  if (!combatant?.raging) return fail('No estás en furia');
  const paid = trySpendBonus(character.campaign_id, character.id);
  if (!paid.ok) return fail(paid.error);
  db.prepare('UPDATE combatants SET raging = 0 WHERE id = ?').run(combatant.id);
  say(character, userId, 'deja la furia.');
  refresh(character);
  return { ok: true };
}

/** Tira el dado de Inspiración bárdica recibido. A qué se suma lo dice la mesa. */
export function rollInspiration(userId, characterId) {
  const character = characterRow(characterId);
  if (!character?.inspiration_die) return fail('No tienes un dado de inspiración');
  if (character.hp_current <= 0) return fail('Estás inconsciente');
  const { roll } = buildServerDamageRoll({
    components: [{ dice: `1d${character.inspiration_die}` }], label: 'Inspiración bárdica', actorName: character.name,
  });
  db.prepare('UPDATE characters SET inspiration_die = NULL WHERE id = ?').run(character.id);
  if (character.campaign_id) postRollMessage(character.campaign_id, { ...roll, kind: 'dice' }, { userId });
  say(character, userId, `usa su inspiración: suma ${roll.total} a un ataque, prueba o salvación.`);
  refresh(character);
  return { ok: true, total: roll.total };
}

function refresh(character) {
  if (!character.campaign_id) return;
  notifyCampaignMap(character.campaign_id);
  notifyCharacter(character.campaign_id, character.id);
  notifyCombat(character.campaign_id);
}
