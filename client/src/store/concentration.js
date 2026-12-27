import { create } from 'zustand';

/** Pregunta pendiente sobre perder la concentración. La pinta ConcentrationPrompt. */
export const useConcentration = create((set, get) => ({
  pending: null,
  ask: (change) => new Promise((resolve) => {
    get().pending?.resolve(false);
    set({ pending: { ...change, resolve } });
  }),
  answer: (accepted) => {
    const { pending } = get();
    set({ pending: null });
    pending?.resolve(accepted);
  },
}));

/**
 * Lanza y, si el servidor avisa de que se perdería otra concentración, lo
 * pregunta antes de repetir. Hasta aceptar no se ha gastado nada.
 */
export async function confirmingConcentration(cast, ask = useConcentration.getState().ask) {
  let response = await cast();
  while (response?.concentration) {
    if (!await ask(response.concentration)) return { cancelled: true };
    response = await cast(response.concentration.current);
  }
  return response;
}
