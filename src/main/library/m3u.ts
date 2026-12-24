import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EntradaM3u {
  ruta: string;
  titulo: string;
  artista: string;
  duracionMs: number;
}

/** Old `.m3u` files are not always in UTF-8. */
export function decodificar(datos: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(datos);
  } catch {
    return new TextDecoder('windows-1252').decode(datos);
  }
}

/** Absolute paths of the files in a playlist. Anything from the internet is left out. */
export function leerM3u(contenido: string, fichero: string): string[] {
  const carpeta = dirname(fichero);
  return contenido
    .split(/\r\n|\r|\n/)
    .map((linea) => linea.replace(/^\uFEFF/, '').trim())
    .filter((linea) => linea && !linea.startsWith('#'))
    .flatMap((linea) => {
      if (linea.startsWith('file://')) {
        try {
          return [fileURLToPath(linea)];
        } catch {
          return [];
        }
      }
      if (/^[a-z][a-z\d+.-]+:\/\//i.test(linea)) return [];
      // From Windows: `C:\Music\record\01.flac`. The drive does not exist here, but the end is useful.
      const ruta = /^[a-z]:\\|\\/i.test(linea) ? linea.replace(/^[a-z]:/i, '').replaceAll('\\', '/') : linea;
      return [isAbsolute(ruta) ? ruta : resolve(carpeta, ruta)];
    });
}

/**
 * Playlist in M3U8. Paths are relative if the music is alongside, so that everything can be copied together.
 */
export function escribirM3u(entradas: readonly EntradaM3u[], destino: string): string {
  const carpeta = dirname(destino);
  const lineas = entradas.flatMap(({ ruta, titulo, artista, duracionMs }) => {
    const cercana = relative(carpeta, ruta);
    const nombre = [artista, titulo].filter(Boolean).join(' - ').replace(/\s+/g, ' ');
    return [`#EXTINF:${Math.round(duracionMs / 1000)},${nombre}`, cercana.startsWith('..') ? ruta : cercana];
  });
  return ['#EXTM3U', ...lineas, ''].join('\n');
}

export const nombreDeLista = (fichero: string): string => basename(fichero, extname(fichero));

const partes = (ruta: string): string[] => ruta.normalize('NFC').toLowerCase().split('/').filter(Boolean);

/**
 * Finds in the library what a playlist asks for. If it comes from another computer, the music folder will be
 * different: then the end of the path counts, as long as there is no doubt.
 */
export function casarRutas(pedidas: readonly string[], conocidas: readonly string[]): (string | null)[] {
  const exactas = new Map(conocidas.map((ruta) => [ruta.normalize('NFC'), ruta]));
  const porFinal = new Map<string, string | null>();
  for (const ruta of conocidas) {
    const trozos = partes(ruta);
    for (const n of [3, 2, 1]) {
      const clave = trozos.slice(-n).join('/');
      porFinal.set(clave, porFinal.has(clave) && porFinal.get(clave) !== ruta ? null : ruta);
    }
  }
  return pedidas.map((pedida) => {
    const exacta = exactas.get(pedida.normalize('NFC'));
    if (exacta) return exacta;
    const trozos = partes(pedida);
    for (const n of [3, 2, 1]) {
      if (trozos.length < n) continue;
      const hallada = porFinal.get(trozos.slice(-n).join('/'));
      if (hallada) return hallada;
    }
    return null;
  });
}
