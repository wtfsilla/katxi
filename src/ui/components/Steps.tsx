import type { ComponentChildren } from 'preact';
import type { PaginaExterna } from '@shared/types';
import { PAGINAS } from '@shared/types';

/** A step with a clickable address. It is written as is in the text, so that it can be read. */
export function PasoEnlace({ texto, pagina }: { texto: string; pagina: PaginaExterna }) {
  const [antes, despues] = texto.split(PAGINAS[pagina]);
  return (
    <li>
      {antes}
      <button
        type="button"
        class="enlace-web"
        onClick={() => void window.katxi.pedir('extras:abrir-pagina', pagina)}
      >
        {PAGINAS[pagina]}
      </button>
      {despues}
    </li>
  );
}

export function Pasos({ children }: { children: ComponentChildren }) {
  return <ol class="pasos">{children}</ol>;
}
