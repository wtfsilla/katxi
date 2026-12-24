import { effect, signal } from '@preact/signals';
import type { Ambito, EstadoBiblioteca, ListaLocal } from '@shared/library';
import type { PeticionReproducir } from '@shared/ipc';
import type { Pista } from '@shared/types';
import { irA, mostrarAviso } from './store';

export type SeccionLocal = 'albumes' | 'artistas' | 'generos' | 'canciones' | 'recientes' | 'listas';
export type VistaLocal =
  | { tipo: 'seccion'; seccion: SeccionLocal }
  | { tipo: 'album'; clave: string }
  | { tipo: 'artista'; nombre: string }
  | { tipo: 'genero'; nombre: string }
  | { tipo: 'lista'; id: number };

export const biblioteca = signal<EstadoBiblioteca>(await window.katxi.pedir('biblioteca:estado'));
window.katxi.alRecibir('biblioteca', (dato) => (biblioteca.value = dato));

export const vistaLocal = signal<VistaLocal>({ tipo: 'seccion', seccion: 'albumes' });
export const filtro = signal('');
const historial = signal<VistaLocal[]>([]);
export const puedeVolver = (): boolean => historial.value.length > 0;

/** Opens a section (starts afresh) or goes into an album, artist… (it is possible to go back). */
export function abrirVista(vista: VistaLocal): void {
  historial.value = vista.tipo === 'seccion' ? [] : [...historial.value, vistaLocal.value];
  filtro.value = '';
  vistaLocal.value = vista;
  irA('local');
}

export function volverVista(): void {
  const previas = [...historial.value];
  const anterior = previas.pop();
  historial.value = previas;
  if (anterior) vistaLocal.value = anterior;
}

export const listas = signal<ListaLocal[]>([]);
effect(() => {
  void biblioteca.value.version;
  void window.katxi.pedir('listas:leer').then((dato) => (listas.value = dato));
});

// ------------------------------------------------------------------ Actions

export const reproducirLocal = (peticion: PeticionReproducir): void =>
  void window.katxi.pedir('biblioteca:reproducir', peticion);

/** Plays this song and goes on with the others on the screen, in the same order. */
export const reproducirDesde = (pistas: readonly Pista[], pista: Pista): void =>
  reproducirLocal({
    que: { tipo: 'ids', ids: pistas.map((p) => p.id) },
    desde: pista.id,
    modo: 'reproducir',
  });

export function encolar(que: Ambito | Pista[], modo: 'siguiente' | 'final', cuantas: number): void {
  const peticion = Array.isArray(que) ? { tipo: 'ids' as const, ids: que.map((p) => p.id) } : que;
  reproducirLocal({ que: peticion, modo });
  mostrarAviso({
    tipo: 'info',
    clave: cuantas === 1 ? 'local.anadidas.uno' : 'local.anadidas.otros',
    datos: { n: cuantas },
  });
}

export async function anadirALista(
  lista: Pick<ListaLocal, 'id' | 'nombre'>,
  pistas: readonly Pista[],
): Promise<void> {
  await window.katxi.pedir('listas:anadir', { id: lista.id, pistas: pistas.map((p) => p.id) });
  mostrarAviso({ tipo: 'info', clave: 'listas.anadidas', datos: { nombre: lista.nombre } });
}
