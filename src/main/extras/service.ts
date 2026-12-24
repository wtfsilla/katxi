import type { Pista } from '@shared/types';

/** What is recorded about a listen. It is stored as is in the offline queue. */
export interface Apunte {
  titulo: string;
  artista: string;
  album: string;
  artistaAlbum?: string;
  duracionMs: number;
  numero?: number;
  url?: string;
  fuente: Pista['fuente'];
  /** Seconds since 1970. */
  momento: number;
}

export const apunteDe = (pista: Pista, inicio: number): Apunte => ({
  titulo: pista.titulo,
  artista: pista.artista,
  album: pista.album,
  duracionMs: pista.duracionMs,
  fuente: pista.fuente,
  momento: Math.floor(inicio / 1000),
  ...(pista.artistaAlbum ? { artistaAlbum: pista.artistaAlbum } : {}),
  ...(pista.numero ? { numero: pista.numero } : {}),
  ...(pista.url ? { url: pista.url } : {}),
});

/** How a submission ended: `reintentar` keeps the entries; `rechazado` gives them up for lost. */
export type Resultado = 'enviado' | 'reintentar' | 'rechazado' | 'sesion-caducada';

export interface ServicioEscuchas {
  readonly nombre: 'lastfm' | 'listenbrainz';
  /** How many it accepts per submission. */
  readonly maximo: number;
  listo(): Promise<boolean>;
  sonando(apunte: Apunte): Promise<void>;
  enviar(apuntes: readonly Apunte[]): Promise<Resultado>;
}

export type PedirHttp = (
  url: string,
  opciones?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
