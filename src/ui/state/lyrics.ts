import { computed, effect, signal } from '@preact/signals';
import type { Letra } from '@shared/lyrics';
import { lineaEn } from '@shared/lyrics';
import { posicionEn } from '@shared/types';
import { config, estado, ventanaVisible } from './store';

/** Lyrics of what is playing. Only requested if some screen shows them. */
export const letra = signal<Letra | null>(null);
export const buscandoLetra = signal(false);
export const lineaActual = signal(-1);

const clavePista = computed(() => {
  const { pista } = estado.value;
  return pista ? `${pista.fuente}:${pista.id}` : null;
});

const repeticion = signal(0);
/** Forgets what was found and searches again. */
export const buscarOtraVez = (): void => void (repeticion.value += 1);

export function seguirLetra(): () => void {
  let turno = 0;
  let atendida = repeticion.peek();
  const pedir = effect(() => {
    const clave = clavePista.value;
    // When search is enabled in Settings, it is tried again.
    void [config.value.letras.buscarEnInternet, config.value.letras.origen];
    const otraVez = repeticion.value !== atendida;
    atendida = repeticion.value;
    const mio = ++turno;
    letra.value = null;
    lineaActual.value = -1;
    buscandoLetra.value = clave !== null;
    if (clave === null) return;
    void window.katxi
      .pedir('letras:leer', { otraVez })
      .then((dato) => {
        if (mio !== turno) return;
        letra.value = dato;
        buscandoLetra.value = false;
      })
      .catch(() => {
        if (mio === turno) buscandoLetra.value = false;
      });
  });

  // Instead of looking at the clock nonstop, it wakes up right when the next line is due.
  const avanzar = effect(() => {
    const actual = estado.value;
    const dato = letra.value;
    if (!dato || dato.lineas.length === 0) return;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const poner = (): void => {
      const ms = posicionEn(actual) - dato.desfaseMs;
      const indice = lineaEn(dato.lineas, ms + 60);
      lineaActual.value = indice;
      const siguiente = dato.lineas[indice + 1];
      if (siguiente && actual.estado === 'reproduciendo' && ventanaVisible.peek()) {
        reloj = setTimeout(poner, Math.max(20, siguiente.ms - ms - 40));
      }
    };
    void ventanaVisible.value;
    poner();
    return () => clearTimeout(reloj);
  });

  return () => {
    pedir();
    avanzar();
  };
}

export function ajustarDesfase(cambio: number | null): void {
  const actual = letra.value;
  if (!actual) return;
  const desfaseMs = cambio === null ? 0 : Math.min(30_000, Math.max(-30_000, actual.desfaseMs + cambio));
  letra.value = { ...actual, desfaseMs };
  void window.katxi.pedir('letras:desfase', { clave: actual.clave, ms: desfaseMs });
}
