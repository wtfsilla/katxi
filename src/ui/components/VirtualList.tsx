import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

interface Props<T> {
  elementos: readonly T[];
  altoFila: number;
  clave: (elemento: T, indice: number) => string;
  /** Row that must stay in view when it changes. */
  enfocar?: number;
  clase?: string;
  etiqueta: string;
  children: (elemento: T, indice: number) => ComponentChildren;
}

const MARGEN = 6;

/** List that only paints what is seen: a library of thousands of songs runs just as smoothly. */
export function ListaVirtual<T>({
  elementos,
  altoFila,
  clave,
  enfocar,
  clase,
  etiqueta,
  children,
}: Props<T>) {
  const caja = useRef<HTMLDivElement>(null);
  const [ventana, setVentana] = useState({ desde: 0, hasta: 30 });

  useLayoutEffect(() => {
    const elemento = caja.current;
    if (!elemento) return;
    const medir = (): void => {
      const desde = Math.max(0, Math.floor(elemento.scrollTop / altoFila) - MARGEN);
      const hasta = Math.ceil((elemento.scrollTop + elemento.clientHeight) / altoFila) + MARGEN;
      setVentana((previa) => (previa.desde === desde && previa.hasta === hasta ? previa : { desde, hasta }));
    };
    medir();
    elemento.addEventListener('scroll', medir, { passive: true });
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => {
      elemento.removeEventListener('scroll', medir);
      observador.disconnect();
    };
  }, [altoFila]);

  useLayoutEffect(() => {
    const elemento = caja.current;
    if (!elemento || enfocar === undefined || enfocar < 0) return;
    // A little below the edge, so that the previous one shows too.
    elemento.scrollTop = Math.max(0, (enfocar - 1) * altoFila);
  }, [enfocar, altoFila]);

  const visibles = elementos.slice(ventana.desde, ventana.hasta);
  return (
    <div class={`lista-virtual ${clase ?? ''}`} ref={caja} role="list" aria-label={etiqueta} tabIndex={-1}>
      <div style={{ height: `${elementos.length * altoFila}px`, position: 'relative' }}>
        {visibles.map((elemento, i) => {
          const indice = ventana.desde + i;
          return (
            <div
              key={clave(elemento, indice)}
              role="listitem"
              aria-setsize={elementos.length}
              aria-posinset={indice + 1}
              class="lista-fila"
              style={{ height: `${altoFila}px`, transform: `translateY(${indice * altoFila}px)` }}
            >
              {children(elemento, indice)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
