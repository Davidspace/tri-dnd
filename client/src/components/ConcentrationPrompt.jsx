import { useConcentration } from '../store/concentration.js';
import Modal from './level-up/Modal.jsx';
import './level-up/level-up.css';

/** «¿Dejas de concentrarte en…?», igual desde la ficha y desde el tablero. */
export default function ConcentrationPrompt() {
  const { pending, answer } = useConcentration();
  if (!pending) return null;
  const { current, next } = pending;
  return (
    <Modal label="Cambiar de concentración" onClose={() => answer(false)}>
      <form onSubmit={(event) => { event.preventDefault(); answer(true); }}>
        <div className="level-body">
          <h2>{current === next ? `¿Volver a lanzar ${next}?` : `¿Dejar ${current}?`}</h2>
          <p>
            Solo puedes concentrarte en un conjuro. Si lanzas {next}, termina {current === next ? 'el efecto anterior' : `el efecto de ${current}`}.
            Si cancelas, no gastas nada.
          </p>
        </div>
        <footer className="level-footer" style={{ padding: '12px 20px' }}>
          <button type="button" onClick={() => answer(false)}>Seguir con {current}</button>
          <button type="submit" className="is-primary">Lanzar {next}</button>
        </footer>
      </form>
    </Modal>
  );
}
