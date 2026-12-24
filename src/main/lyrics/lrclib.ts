import type { Pista } from '@shared/types';

/** Response from LRCLIB (https://lrclib.net/docs), a free service that needs no key. */
export interface RegistroLrclib {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export type Pedir = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export const URL_LRCLIB = 'https://lrclib.net';
/** A different version (live, remix) does not match the times. */
const DIFERENCIA_MAXIMA_S = 4;

/** Removes what stores add to the title and LRCLIB does not usually have. */
export function limpiarTitulo(titulo: string): string {
  return (
    titulo
      .replace(/\s*[([](?:feat\.?|ft\.?|con|with)\s[^)\]]*[)\]]/gi, '')
      .replace(/\s*[([][^)\]]*(?:remaster|versión|version|edit|mono|stereo|deluxe|bonus)[^)\]]*[)\]]/gi, '')
      .replace(/\s+-\s+[^-]*(?:remaster|versión|version|edit|mono|stereo|single)[^-]*$/i, '')
      .trim() || titulo
  );
}

/** "A, B & C" or "A feat. B": the first one is who people search for. */
export const primerArtista = (artista: string): string =>
  artista.split(/\s*(?:,|&|\s+y\s+|\s+and\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+con\s+)\s*/i)[0]?.trim() || artista;

/** Picks the best result of a search: similar duration and, if possible, with times. */
export function elegirMejor(resultados: readonly RegistroLrclib[], duracionS: number): RegistroLrclib | null {
  const nota = (r: RegistroLrclib): number => {
    const diferencia = duracionS > 0 ? Math.abs((r.duration ?? 0) - duracionS) : 0;
    if (diferencia > DIFERENCIA_MAXIMA_S) return Number.NEGATIVE_INFINITY;
    return (r.syncedLyrics ? 10 : r.plainLyrics ? 4 : 0) - diferencia;
  };
  const [mejor] = [...resultados].sort((a, b) => nota(b) - nota(a));
  return mejor && nota(mejor) > Number.NEGATIVE_INFINITY ? mejor : null;
}

/**
 * First the exact query; if it does not bring the times, a search with the clean title, and lastly a
 * free-text one. If there are only lyrics without times, that is better than nothing.
 */
export async function buscarEnLrclib(
  pista: Pista,
  pedir: Pedir,
  base = URL_LRCLIB,
): Promise<RegistroLrclib | null> {
  const segundos = Math.round(pista.duracionMs / 1000);
  const consultar = async (ruta: string, datos: Record<string, string>): Promise<unknown> => {
    const direccion = new URL(ruta, base);
    for (const [clave, valor] of Object.entries(datos)) direccion.searchParams.set(clave, valor);
    const respuesta = await pedir(direccion.href);
    if (respuesta.ok) return respuesta.json();
    if (respuesta.status === 404 || respuesta.status === 400) return null;
    throw new Error(`LRCLIB answered ${respuesta.status}`);
  };

  const exacta = (await consultar('/api/get', {
    track_name: pista.titulo,
    artist_name: pista.artista,
    ...(pista.album ? { album_name: pista.album } : {}),
    ...(segundos > 0 ? { duration: String(segundos) } : {}),
  })) as RegistroLrclib | null;
  if (exacta?.syncedLyrics || exacta?.instrumental) return exacta;

  const titulo = limpiarTitulo(pista.titulo);
  const artista = primerArtista(pista.artista);
  let mejor = exacta?.plainLyrics ? exacta : null;
  const consultas: Record<string, string>[] = [
    { track_name: titulo, artist_name: artista },
    { q: `${artista} ${titulo}` },
  ];
  for (const datos of consultas) {
    const lista = await consultar('/api/search', datos);
    const hallada = Array.isArray(lista) ? elegirMejor(lista as RegistroLrclib[], segundos) : null;
    if (hallada?.syncedLyrics || hallada?.instrumental) return hallada;
    mejor ??= hallada?.plainLyrics ? hallada : null;
    // The free-text one is only for when there is nothing at all.
    if (mejor) return mejor;
  }
  return mejor;
}
