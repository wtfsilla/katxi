import { createHash } from 'node:crypto';
import { VARIOS_ARTISTAS } from '@shared/library';
import { basename, dirname, extname } from 'node:path';
import type { IAudioMetadata } from 'music-metadata';
import { normalizar } from '@shared/search';

/** A song just as it is stored in the database. */
export interface FilaPista {
  ruta: string;
  mtime: number;
  tamano: number;
  titulo: string;
  artista: string;
  album: string;
  artistaAlbum: string;
  claveAlbum: string;
  numero: number | null;
  disco: number | null;
  ano: number | null;
  generos: string[];
  compositor: string | null;
  duracionMs: number;
  caratula: string | null;
  codec: string;
  frecuencia: number | null;
  bits: number | null;
  tasa: number | null;
  sinPerdida: boolean;
}

export const EXTENSIONES = new Set(
  [
    'flac',
    'mp3',
    'ogg',
    'oga',
    'opus',
    'm4a',
    'aac',
    'wav',
    'aif',
    'aiff',
    'wv',
    'ape',
    'mpc',
    'dsf',
    'dff',
  ].map((e) => `.${e}`),
);

const huella = (...partes: string[]): string =>
  createHash('sha1').update(partes.map(normalizar).join('\u0000')).digest('hex').slice(0, 20);

/** "CD1", "Disc 2"… are parts of the same album, not different albums. */
const sinDisco = (carpeta: string): string =>
  /^(cd|disc|disco|disk)[\s._-]*\d+$/i.test(basename(carpeta)) ? dirname(carpeta) : carpeta;

/**
 * Which songs make up an album. With an album artist, that and the title; without one, the folder, so that a
 * badly tagged compilation does not split into twenty pieces.
 */
export function claveAlbum(ruta: string, album: string, artistaAlbum: string | undefined): string {
  if (!album) return huella('sin-album', sinDisco(dirname(ruta)));
  return artistaAlbum ? huella(artistaAlbum, album) : huella('carpeta', sinDisco(dirname(ruta)), album);
}

/** Gets what it can from the name: "03 - Artist - Title.mp3". */
export function delNombre(ruta: string): { titulo: string; artista?: string; numero?: number } {
  const nombre = basename(ruta, extname(ruta)).replaceAll('_', ' ').trim();
  const partes = /^(?:(\d{1,3})(?:\s*[.-]\s*|\s+))?(?:(.+?)\s+-\s+)?(.+)$/.exec(nombre);
  const [, numero, artista, titulo = nombre] = partes ?? [];
  return {
    titulo: titulo.trim(),
    ...(artista ? { artista: artista.trim() } : {}),
    ...(numero ? { numero: Number(numero) } : {}),
  };
}

const primeroNoVacio = (...textos: (string | undefined)[]): string =>
  textos.map((t) => t?.trim()).find(Boolean) ?? '';

export function filaDe(
  ruta: string,
  { mtime, tamano }: { mtime: number; tamano: number },
  { common, format }: Pick<IAudioMetadata, 'common' | 'format'>,
  caratula: string | null,
): FilaPista {
  const nombre = common.title ? null : delNombre(ruta);
  const album = primeroNoVacio(common.album);
  const artistaAlbum = primeroNoVacio(common.albumArtist, common.compilation ? VARIOS_ARTISTAS : undefined);
  const artista = primeroNoVacio(common.artist, common.artists?.join(', '), nombre?.artista, artistaAlbum);
  return {
    ruta,
    mtime,
    tamano,
    titulo: primeroNoVacio(common.title, nombre?.titulo),
    artista,
    album,
    artistaAlbum: artistaAlbum || artista,
    claveAlbum: claveAlbum(ruta, album, artistaAlbum || undefined),
    numero: common.trackNumber ?? nombre?.numero ?? null,
    disco: common.discNumber ?? null,
    ano: common.originalYear ?? common.year ?? null,
    generos: [
      ...new Set((common.genres ?? []).flatMap((g) => g.split(/\s*[;/|]\s*/)).map((g) => g.trim())),
    ].filter(Boolean),
    compositor: common.composers?.join(', ') || null,
    duracionMs: Math.round((format.duration ?? 0) * 1000),
    caratula,
    codec: format.codec ?? extname(ruta).slice(1).toUpperCase(),
    frecuencia: format.sampleRate ?? null,
    bits: format.bitsPerSample ?? null,
    tasa: format.bitrate ? Math.round(format.bitrate / 1000) : null,
    sinPerdida: format.lossless ?? false,
  };
}
