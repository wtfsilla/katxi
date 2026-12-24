import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../state/store';
import { superponer } from '../state/apple-view';
import { Boton } from './basics';

interface Peticion {
  titulo: string;
  /** With a text field it asks for a name; without one, it only confirms. */
  campo?: { etiqueta: string; valor: string };
  nota?: string;
  aceptar: string;
  alAceptar: (texto: string) => void;
}

const peticion = signal<Peticion | null>(null);
export const preguntar = (nueva: Peticion): void => {
  peticion.value = nueva;
};

function Contenido({ datos }: { datos: Peticion }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const soltar = superponer();
    dialogo.current?.showModal();
    campo.current?.select();
    return soltar;
  }, []);
  const cerrar = (): void => {
    peticion.value = null;
  };
  const aceptar = (): void => {
    const texto = campo.current?.value.trim() ?? '';
    if (datos.campo && !texto) return;
    cerrar();
    datos.alAceptar(texto);
  };
  return (
    <dialog ref={dialogo} class="dialogo" aria-label={datos.titulo} onClose={cerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          aceptar();
        }}
      >
        <h2>{datos.titulo}</h2>
        {datos.nota && <p class="nota">{datos.nota}</p>}
        {datos.campo && (
          <input
            ref={campo}
            type="text"
            class="texto"
            aria-label={datos.campo.etiqueta}
            placeholder={datos.campo.etiqueta}
            defaultValue={datos.campo.valor}
            maxLength={200}
            autofocus
          />
        )}
        <div class="acciones">
          <Boton onClick={cerrar}>{t('listas.cancelar')}</Boton>
          <Boton principal onClick={aceptar}>
            {datos.aceptar}
          </Boton>
        </div>
      </form>
    </dialog>
  );
}

export const DialogoTexto = () => (peticion.value ? <Contenido datos={peticion.value} /> : null);
