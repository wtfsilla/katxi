import type { Pista } from '@shared/types';
import { abrirVista } from './library';

/** There is a page to go to: demo songs and those opened on their own do not have one. */
export const tienePagina = (pista: Pista): boolean =>
  pista.fuente === 'apple' ? pista.url !== undefined : pista.fuente === 'local' && /^\d+$/.test(pista.id);

export async function irAlAlbum(pista: Pista): Promise<void> {
  if (pista.fuente === 'apple') return window.katxi.pedir('apple:ver', 'album');
  const album = (await window.katxi.pedir('biblioteca:albumes', {})).find(
    (a) => a.titulo === pista.album && (a.artista === pista.artistaAlbum || a.caratula === pista.caratula),
  );
  if (album) abrirVista({ tipo: 'album', clave: album.clave });
}

export async function irAlArtista(pista: Pista): Promise<void> {
  if (pista.fuente === 'apple') return window.katxi.pedir('apple:ver', 'artista');
  abrirVista({ tipo: 'artista', nombre: pista.artistaAlbum || pista.artista });
}
