import { useEffect, useRef } from 'react';

/** Ventana modal nativa: el navegador atrapa el foco y lo devuelve al cerrar. */
export default function Modal({ label, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className={`level-modal ${wide ? 'is-wide' : ''}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      // Los atajos del tablero no deben oír lo que se teclea aquí.
      onKeyDown={(event) => event.stopPropagation()}>
      {children}
    </dialog>
  );
}
