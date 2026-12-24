import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { normalizar } from '@shared/search';
import { superponer } from '../state/apple-view';
import { Icono } from './basics';
import type { NombreIcono } from './icons';

export interface OpcionMenu {
  texto: string;
  icono?: NombreIcono;
  /** Title separating groups: it cannot be chosen. */
  titulo?: boolean;
  elegir?: () => void;
}

interface MenuAbierto {
  x: number;
  y: number;
  etiqueta: string;
  opciones: OpcionMenu[];
}

const abierto = signal<MenuAbierto | null>(null);
const cerrar = (): void => {
  abierto.value = null;
};

/** Opens a menu under an element. For when the options arrive after the click. */
export function abrirMenuJunto(elemento: HTMLElement, etiqueta: string, opciones: OpcionMenu[]): void {
  const { right, bottom } = elemento.getBoundingClientRect();
  abierto.value = { x: right, y: bottom, etiqueta, opciones };
}

/** Opens a menu by the pointer or, with the keyboard, under the element. */
export function abrirMenu(evento: MouseEvent, etiqueta: string, opciones: OpcionMenu[]): void {
  evento.preventDefault();
  const conTeclado = evento.detail === 0 && evento.type === 'click';
  const caja = (evento.currentTarget as HTMLElement).getBoundingClientRect();
  abierto.value = {
    x: conTeclado || evento.type === 'click' ? caja.right : evento.clientX,
    y: conTeclado || evento.type === 'click' ? caja.bottom : evento.clientY,
    etiqueta,
    opciones,
  };
}

function Contenido({ menu }: { menu: MenuAbierto }) {
  const caja = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const elemento = caja.current;
    if (!elemento) return;
    const { width, height } = elemento.getBoundingClientRect();
    // Make it fit: if there is no room, it opens to the other side.
    elemento.style.left = `${Math.max(8, menu.x + width > innerWidth - 8 ? menu.x - width : menu.x)}px`;
    elemento.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - height - 8))}px`;
    const soltar = superponer();
    const previo = document.activeElement as HTMLElement | null;
    elemento.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const fuera = (evento: Event): void => {
      if (!elemento.contains(evento.target as Node)) cerrar();
    };
    document.addEventListener('pointerdown', fuera, true);
    window.addEventListener('blur', cerrar);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('blur', cerrar);
      window.removeEventListener('resize', cerrar);
      soltar();
      previo?.focus();
    };
  }, [menu]);

  const alPulsar = (evento: KeyboardEvent): void => {
    const opciones = [...(caja.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const actual = opciones.indexOf(document.activeElement as HTMLElement);
    const destino = {
      ArrowDown: (actual + 1) % opciones.length,
      ArrowUp: (actual - 1 + opciones.length) % opciones.length,
      Home: 0,
      End: opciones.length - 1,
    }[evento.key];
    // A letter jumps to the next option starting with it.
    const porLetra = (): HTMLElement | undefined => {
      if (evento.key.length !== 1 || evento.key === ' ' || evento.ctrlKey || evento.altKey) return undefined;
      const letra = normalizar(evento.key);
      return [...opciones.slice(actual + 1), ...opciones.slice(0, actual + 1)].find((opcion) =>
        normalizar(opcion.textContent?.trim() ?? '').startsWith(letra),
      );
    };
    if (destino !== undefined) opciones[destino]?.focus();
    else if (porLetra()) porLetra()?.focus();
    else if (evento.key === 'Escape' || evento.key === 'Tab') cerrar();
    else return;
    evento.preventDefault();
    evento.stopPropagation();
  };

  return (
    <div class="menu-contextual" role="menu" aria-label={menu.etiqueta} ref={caja} onKeyDown={alPulsar}>
      {menu.opciones.map((opcion, i) =>
        opcion.titulo ? (
          <p key={i} role="presentation">
            {opcion.texto}
          </p>
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              cerrar();
              opcion.elegir?.();
            }}
          >
            {opcion.icono ? <Icono nombre={opcion.icono} lado={16} /> : <span class="sin-icono" />}
            {opcion.texto}
          </button>
        ),
      )}
    </div>
  );
}

export const Menu = () => (abierto.value ? <Contenido menu={abierto.value} /> : null);
