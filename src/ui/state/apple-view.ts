import { effect, signal } from '@preact/signals';
import type { Rectangulo } from '@shared/types';
import { apple, aspecto, config, css, ruta } from './store';

/**
 * Apple's page is a native view that always stays above the HTML. When a menu has to cover it, it is swapped
 * for a picture of itself while that lasts.
 */
const hueco = signal<Rectangulo | null>(null);
const superposiciones = signal(0);
export const foto = signal<string | null>(null);

/** Call when opening something that overlaps; returns the function to close it. */
export function superponer(): () => void {
  superposiciones.value += 1;
  let abierta = true;
  return () => {
    if (abierta) superposiciones.value -= 1;
    abierta = false;
  };
}

export function observarHueco(elemento: HTMLElement): () => void {
  const medir = (): void => {
    const r = elemento.getBoundingClientRect();
    const nuevo = { x: r.x, y: r.y, ancho: r.width, alto: r.height };
    const previo = hueco.value;
    if (previo && Object.keys(nuevo).every((k) => nuevo[k as 'x'] === previo[k as 'x'])) return;
    hueco.value = nuevo;
  };
  const observador = new ResizeObserver(medir);
  observador.observe(elemento);
  observador.observe(document.body);
  medir();
  return () => {
    observador.disconnect();
    hueco.value = null;
  };
}

let turno = 0;
effect(() => {
  const sitio = hueco.value;
  const tapada = superposiciones.value > 0;
  const util = ruta.value === 'apple' && sitio !== null && apple.value.errorCarga === null;
  // Reading the settings makes it reposition when the corners change.
  void config.value.aspecto;
  const radio = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--radio-panel'),
  );
  const rectangulo = sitio ?? { x: 0, y: 0, ancho: 0, alto: 0 };
  const mio = ++turno;
  void (async () => {
    if (util && tapada && foto.peek() === null) {
      const imagen = await window.katxi.pedir('apple:congelar').catch(() => null);
      if (mio !== turno) return;
      foto.value = imagen;
    }
    await window.katxi.pedir('apple:colocar', { visible: util && !tapada, rectangulo, radio });
    if (mio === turno && !tapada) foto.value = null;
  })();
});

/** Sends the page the colors that are really seen, including those of `custom.css`. */
effect(() => {
  void [aspecto.value, config.value.aspecto, css.value];
  // One frame later, with the attributes and sheets already applied.
  requestAnimationFrame(() => {
    const estilo = getComputedStyle(document.documentElement);
    const leer = (nombre: string): string => estilo.getPropertyValue(nombre).trim();
    void window.katxi.pedir('apple:colores', {
      fondo: leer('--fondo'),
      vista: leer('--vista'),
      texto: leer('--texto'),
      textoSuave: leer('--texto-suave'),
      linea: leer('--linea-fuerte'),
      acento: leer('--acento'),
      sobreAcento: leer('--sobre-acento'),
    });
  });
});
