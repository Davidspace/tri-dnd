// Indomable (guerrero, SRD 5.1): repetir una salvación fallida y quedarse con
// la nueva tirada. Lo ofrece cualquier salvación —conjuros, trampas, fluidos,
// concentración o muerte— antes de que su efecto se aplique.
import { resourceLeft, spendResource } from './classResources.js';
import { notifyCharacter, postSystemMessage } from './liveMap.js';
import { pendingRolls } from './pendingRolls.js';

/**
 * `recuperar`: cómo aplicar el fallo si el servidor se reinicia mientras decide.
 * La nueva tirada, o null si no le quedan usos o prefiere guardarlo.
 */
export async function offerIndomitable({ campaignId, character, etiqueta, caracteristica = null, tirar, alTirar = null, evaluar = null, recuperar = null }) {
  if (!character || !resourceLeft(character.id, 'indomable')) return null;
  const { roll } = await pendingRolls.solicitar({
    campaignId,
    characterId: character.id,
    ownerUserId: character.user_id ?? null,
    tipo: 'indomable',
    opcional: true,
    etiqueta: 'Usar Indomable',
    nombre: character.name,
    caracteristica,
    origen: `Has fallado: ${etiqueta}. Puedes repetirla y quedarte con la nueva tirada.`,
    tirar: () => {
      spendResource(character.id, 'indomable');
      notifyCharacter(campaignId, character.id);
      postSystemMessage(campaignId, `${character.name} es indomable y repite la salvación.`);
      return tirar();
    },
    alTirar,
    evaluar,
    recuperar,
  });
  return roll ?? null;
}
