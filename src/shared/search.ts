import type { IdFuente } from './types';

export type TipoResultado = 'cancion' | 'album' | 'artista' | 'lista';

/** Result of searching a source. Understood by the same source that gave it. */
export interface Resultado {
  fuente: IdFuente;
  tipo: TipoResultado;
  id: string;
  titulo: string;
  subtitulo: string;
  caratula?: string;
  /** A playlist that songs can be added to. */
  editable?: boolean;
}

export type ModoAbrir = 'reproducir' | 'siguiente' | 'final';

/** Lower case and without accents: "cancion" finds "Canción". */
export const normalizar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Every word must be there, in any order. */
export function coincide(texto: string, consulta: string): boolean {
  const donde = normalizar(texto);
  return normalizar(consulta)
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra));
}
