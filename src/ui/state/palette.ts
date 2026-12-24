import { computed, effect, signal } from '@preact/signals';
import { direccionCaratula } from '../components/Cover';
import { colorPrincipal } from './color';
import { config, estado, ruta } from './store';

/**
 * Main color of the cover. CSS then decides its lightness according to the mode, so the text always contrasts
 * even if the cover is white or black.
 */
export const tinte = signal<string | null>(null);

const LADO = 40;

let ultima = '';

async function calcular(direccion: string): Promise<void> {
  const imagen = new Image();
  if (import.meta.env.DEV) imagen.crossOrigin = 'anonymous';
  imagen.src = direccion;
  try {
    await imagen.decode();
  } catch {
    if (direccion === ultima) tinte.value = null;
    return;
  }
  const lienzo = new OffscreenCanvas(LADO, LADO).getContext('2d', { willReadFrequently: true });
  if (!lienzo || direccion !== ultima) return;
  lienzo.drawImage(imagen, 0, 0, LADO, LADO);
  tinte.value = colorPrincipal(lienzo.getImageData(0, 0, LADO, LADO).data);
}

/** Calculates the tint of what is playing. Used by the miniplayer, and by the window only if needed. */
export const seguirTinte = (): (() => void) =>
  effect(() => {
    const direccion = direccionCaratula(estado.value.pista?.caratula, 64) ?? '';
    if (direccion === ultima) return;
    ultima = direccion;
    if (direccion) void calcular(direccion);
    else tinte.value = null;
  });

effect(() => {
  if (tinte.value) document.documentElement.style.setProperty('--tinte', tinte.value);
  else document.documentElement.style.removeProperty('--tinte');
});

/** Which part of the window takes the color of the cover. */
export const tenido = computed(() => {
  const cuando = config.value.aspecto.tinte;
  if (cuando === 'nunca' || !tinte.value) return undefined;
  if (ruta.value === 'reproduciendo') return 'todo';
  return cuando === 'siempre' ? 'marco' : undefined;
});
