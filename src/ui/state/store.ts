import { computed, effect, signal } from '@preact/signals';
import type { CambioConfig } from '@shared/config';
import type { Instantanea } from '@shared/ipc';
import type { Clave, Datos } from '@shared/i18n/index';
import { crearTraductor, idiomaVisible } from '@shared/i18n/index';
import type { Orden } from '@shared/commands';
import { posicionEn } from '@shared/types';
import type { IdFuente, Mensaje } from '@shared/types';

/**
 * Interface state. The main process is in charge; here there are only copies refreshed by its notices, plus
 * what belongs to the screen (route, menus).
 */
export const instantanea: Instantanea = await window.katxi.pedir('instantanea:leer');

export const estado = signal(instantanea.estado);
export const cola = signal(instantanea.cola);
export const config = signal(instantanea.config);
export const aspecto = signal(instantanea.aspecto);
export const apple = signal(instantanea.apple);
export const temporizador = signal(instantanea.temporizador);
export const miniAbierto = signal(instantanea.mini);
export const css = signal(instantanea.css);

window.katxi.alRecibir('estado', (dato) => (estado.value = dato));
window.katxi.alRecibir('cola', (dato) => (cola.value = dato));
window.katxi.alRecibir('config', (dato) => (config.value = dato));
window.katxi.alRecibir('aspecto', (dato) => (aspecto.value = dato));
window.katxi.alRecibir('apple', (dato) => (apple.value = dato));
window.katxi.alRecibir('temporizador', (dato) => (temporizador.value = dato));
window.katxi.alRecibir('mini', (dato) => (miniAbierto.value = dato));
window.katxi.alRecibir('css', (dato) => (css.value = dato));

// ------------------------------------------------------------------ Language

export const idioma = computed(() =>
  idiomaVisible(config.value.idioma === 'sistema' ? instantanea.idioma : config.value.idioma),
);
const traductor = computed(() => crearTraductor(idioma.value));
export const t = (clave: Clave, datos?: Datos): string => traductor.value(clave, datos);
effect(() => {
  document.documentElement.lang = idioma.value;
});

// ------------------------------------------------------------------ Navigation

export type Ruta = 'apple' | 'local' | 'reproduciendo' | 'estadisticas' | 'ajustes';
const RUTAS = new Set<string>(['apple', 'local', 'reproduciendo', 'estadisticas', 'ajustes']);

/** It opens where you were listening: with local music, Apple's page is not even loaded. */
const RUTA_INICIAL: Record<IdFuente, Ruta> = {
  apple: 'apple',
  local: 'local',
  simulada: 'reproduciendo',
};
export const ruta = signal<Ruta>(RUTA_INICIAL[estado.value.fuente]);
export const seccionAjustes = signal<
  | 'aspecto'
  | 'ventana'
  | 'sonido'
  | 'biblioteca'
  | 'reproduccion'
  | 'servicios'
  | 'atajos'
  | 'sistema'
  | 'apple'
>('aspecto');

/** Where the close button of "Playing" goes back to. */
let rutaAnterior: Ruta = ruta.value === 'reproduciendo' ? 'apple' : ruta.value;
export const volver = (): void => irA(rutaAnterior);

/** Side panel on the screens other than "Playing". */
export const panelLateral = signal<'letras' | 'cola' | null>(null);
export const buscadorAbierto = signal(false);

export function alternarPanel(panel: 'letras' | 'cola'): void {
  if (ruta.value === 'reproduciendo') {
    const actual = config.value.reproduciendo.panel;
    cambiarConfig({ reproduciendo: { panel: actual === panel ? 'nada' : panel } });
  } else {
    panelLateral.value = panelLateral.value === panel ? null : panel;
  }
}

export const panelVisible = (panel: 'letras' | 'cola'): boolean =>
  (ruta.value === 'reproduciendo' ? config.value.reproduciendo.panel : panelLateral.value) === panel;

export function irA(destino: string): void {
  const [principal = '', seccion] = destino.split('/');
  if (RUTAS.has(principal)) {
    if (ruta.value !== 'reproduciendo') rutaAnterior = ruta.value;
    ruta.value = principal as Ruta;
  }
  if (principal === 'ajustes' && seccion) seccionAjustes.value = seccion as typeof seccionAjustes.value;
}
window.katxi.alRecibir('navegar', irA);

// ------------------------------------------------------------------ Notices

export interface Aviso extends Mensaje {
  id: number;
}
export const avisos = signal<Aviso[]>([]);
let contadorAvisos = 0;

export function mostrarAviso(mensaje: Mensaje): void {
  // Repeating the same notice does not stack it.
  const otros = avisos.value.filter((a) => a.clave !== mensaje.clave).slice(-2);
  const aviso = { ...mensaje, id: ++contadorAvisos };
  avisos.value = [...otros, aviso];
  setTimeout(() => cerrarAviso(aviso.id), mensaje.tipo === 'error' ? 9000 : 5000);
}
export const cerrarAviso = (id: number): void => {
  avisos.value = avisos.value.filter((a) => a.id !== id);
};
window.katxi.alRecibir('mensaje', mostrarAviso);

// ------------------------------------------------------------------ Actions

export const ordenar = (orden: Orden): void => void window.katxi.pedir('orden', orden);
export const cambiarConfig = (cambio: CambioConfig): void =>
  void window.katxi.pedir('config:cambiar', cambio);

// ------------------------------------------------------------------ Position

/** The window is visible. While hidden, every clock in the interface stops. */
export const ventanaVisible = signal(!document.hidden);
document.addEventListener('visibilitychange', () => (ventanaVisible.value = !document.hidden));

const PASO_POSICION_MS = 500;

/**
 * Position of the song. It only advances if music is playing and the window is visible. It follows the song's
 * half seconds: the clock changes when it should and with the least work.
 */
export const posicion = signal(posicionEn(estado.value));
effect(() => {
  const actual = estado.value;
  if (actual.estado !== 'reproduciendo' || !ventanaVisible.value) {
    posicion.value = posicionEn(actual);
    return;
  }
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const avanzar = (): void => {
    const ms = posicionEn(actual);
    posicion.value = ms;
    reloj = setTimeout(avanzar, PASO_POSICION_MS - (ms % PASO_POSICION_MS) + 5);
  };
  avanzar();
  return () => clearTimeout(reloj);
});
