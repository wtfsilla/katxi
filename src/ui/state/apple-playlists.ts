import { computed, effect, signal } from '@preact/signals';
import type { Resultado } from '@shared/search';
import type { Pista } from '@shared/types';
import { lateralAncha } from './appearance';
import { apple, buscadorAbierto, config, mostrarAviso } from './store';

/** The Apple Music account's playlists. Requested when they are about to be seen, not every so often. */
export const listasApple = signal<Resultado[]>([]);

const RECIENTES_MS = 60_000;
let pedidas = 0;

export const listasEnLateral = computed(() => {
  const { lateralOculta, lateralListas } = config.value.aspecto;
  return lateralAncha.value && !lateralOculta && lateralListas;
});
const lista = computed(() => apple.value.gancho === 'conectado' && apple.value.sesionIniciada);
/** Touching the library on the page may have changed one. */
const enBiblioteca = computed(() => (apple.value.url?.includes('/library/') ? apple.value.url : ''));

async function pedirListas(): Promise<void> {
  pedidas = Date.now();
  const nuevas = await window.katxi.pedir('apple:listas');
  if (nuevas) listasApple.value = nuevas;
  else pedidas = 0;
}

/** Those that accept new songs, freshly requested if not available yet. */
export async function listasEditables(): Promise<Resultado[]> {
  if (listasApple.value.length === 0) await pedirListas();
  return listasApple.value.filter((lista) => lista.editable);
}

export async function anadirAApple(
  pista: Pista,
  destino: { lista: string } | { nombre: string },
  nombre: string,
): Promise<void> {
  const bien = await window.katxi.pedir('apple:a-lista', { id: pista.id, destino });
  mostrarAviso(
    bien
      ? { tipo: 'info', clave: 'listas.anadidas', datos: { nombre } }
      : { tipo: 'error', clave: 'listas.noAnadida', datos: { nombre } },
  );
  if (bien && 'nombre' in destino) await pedirListas();
}

effect(() => {
  void enBiblioteca.value;
  if (!apple.value.sesionIniciada) {
    pedidas = 0;
    if (listasApple.peek().length > 0) listasApple.value = [];
    return;
  }
  if (!lista.value || !(listasEnLateral.value || buscadorAbierto.value)) return;
  if (Date.now() - pedidas >= RECIENTES_MS) void pedirListas();
});
