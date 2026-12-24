import { statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rutaDeEnlace } from '@apple/web';
import { EXTENSIONES } from './library/tags';

export interface Argumentos {
  simulada: boolean;
  oculta: boolean;
  /** Internal Apple Music path requested with a link (`/es/album/…`). */
  enlace: string | null;
  /** Songs, playlists or folders on the disk, with the full path. */
  ficheros: string[];
}

const esCarpeta = (ruta: string): boolean =>
  statSync(ruta, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Full path if it looks like music, an M3U playlist or a folder; otherwise, null. */
export function ficheroDeMusica(texto: string, carpeta = process.cwd()): string | null {
  let ruta = texto;
  if (texto.startsWith('file://')) {
    try {
      ruta = fileURLToPath(texto);
    } catch {
      return null;
    }
  }
  const extension = extname(ruta).toLowerCase();
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(ruta)) return null;
  const completa = resolve(carpeta, ruta);
  return EXTENSIONES.has(extension) || ['.m3u', '.m3u8'].includes(extension) || esCarpeta(completa)
    ? completa
    : null;
}

/** Reads the command line. Chromium adds options of its own, which are ignored. */
export function leerArgumentos(argv: readonly string[], carpeta = process.cwd()): Argumentos {
  let enlace: string | null = null;
  const ficheros: string[] = [];
  // In development it is started with `electron .`, or with the full path: the first thing is the app itself.
  let esLaApp = Boolean(process.defaultApp);
  for (const argumento of argv.slice(1)) {
    if (argumento.startsWith('-')) continue;
    if (esLaApp) {
      esLaApp = false;
      continue;
    }
    const fichero = ficheroDeMusica(argumento, carpeta);
    if (fichero) ficheros.push(fichero);
    else enlace ??= rutaDeEnlace(argumento);
  }
  return {
    simulada: argv.includes('--demo'),
    oculta: argv.includes('--hidden'),
    enlace,
    ficheros,
  };
}
