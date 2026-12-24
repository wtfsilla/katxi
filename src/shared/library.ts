import type { Pista } from './types';

export interface AlbumLocal {
  clave: string;
  titulo: string;
  artista: string;
  ano: number | null;
  pistas: number;
  duracionMs: number;
  caratula?: string;
}

export interface ArtistaLocal {
  nombre: string;
  albumes: number;
  pistas: number;
  caratula?: string;
}

export interface GeneroLocal {
  nombre: string;
  albumes: number;
  pistas: number;
  caratula?: string;
}

export interface ListaLocal {
  id: number;
  nombre: string;
  pistas: number;
  duracionMs: number;
  caratulas: string[];
}

/** This is how a compilation with no artist of its own is stored. On screen it is translated. */
export const VARIOS_ARTISTAS = 'Varios artistas';

/** Which songs: screens and playback queues come from here. */
export type Ambito =
  | { tipo: 'todas' }
  | { tipo: 'recientes' }
  | { tipo: 'album'; clave: string }
  | { tipo: 'artista'; nombre: string }
  | { tipo: 'genero'; nombre: string }
  | { tipo: 'lista'; id: number };

export type OrdenCanciones = 'titulo' | 'artista' | 'album' | 'anadida' | 'duracion';

export interface EstadoBiblioteca {
  carpetas: { ruta: string; accesible: boolean }[];
  /** The system's music folder (`~/Music`), if it exists and has not been added. */
  sugerida: string | null;
  escaneo: { hechas: number; total: number } | null;
  pistas: number;
  /** What the last scan could not read. Only the first few paths. */
  ilegibles: { total: number; rutas: string[] };
  /** Changes when the screens must be read again. */
  version: number;
  hayMpv: boolean;
}

export type { Pista };
