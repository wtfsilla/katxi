import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { app, protocol, session } from 'electron';
import { ficheroPropio } from './covers';
import { compilado } from './resources';

/**
 * Own protocol `katxi://`. The interface is not loaded with `file://`: that way it has a real origin, a
 * strict content policy and no access to the disk.
 */
export const ORIGEN_INTERFAZ = 'katxi://app';

const POLITICA = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' katxi: data: blob:",
  'media-src katxi:',
  "connect-src 'self' katxi:",
  "worker-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

export function anunciarProtocolo(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'katxi',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        codeCache: true,
        corsEnabled: true,
      },
    },
  ]);
}

const noEncontrado = (): Response => new Response('No encontrado', { status: 404 });

async function servirInterfaz(url: URL): Promise<Response> {
  const raiz = compilado('renderer');
  const fichero = normalize(join(raiz, decodeURIComponent(url.pathname)));
  if (!fichero.startsWith(raiz + sep)) return noEncontrado();
  return responderFichero(fichero, { 'Content-Security-Policy': POLITICA });
}

async function responderFichero(fichero: string, cabeceras: Record<string, string> = {}): Promise<Response> {
  try {
    const datos = await readFile(fichero);
    return new Response(new Uint8Array(datos), {
      headers: {
        'Content-Type': TIPOS[extname(fichero).toLowerCase()] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        ...cabeceras,
      },
    });
  } catch {
    return noEncontrado();
  }
}

/** Electron grants everything unless told otherwise, and the interface needs no permissions. */
export function limitarPermisos(): void {
  const { defaultSession } = session;
  defaultSession.setPermissionRequestHandler((_c, _permiso, responder) => responder(false));
  defaultSession.setPermissionCheckHandler(() => false);
}

export function servirProtocolo(): void {
  protocol.handle('katxi', async (peticion) => {
    const url = new URL(peticion.url);
    if (url.host !== 'app') return noEncontrado();
    if (!url.pathname.startsWith('/caratula/')) return servirInterfaz(url);
    const fichero = await ficheroPropio(url);
    if (!fichero) return noEncontrado();
    return responderFichero(fichero, {
      // Covers do not change: Chromium's cache avoids reading them again.
      'Cache-Control': 'max-age=86400',
      // With `npm run dev` the interface comes from Vite and needs permission to read their colors.
      ...(process.env['ELECTRON_RENDERER_URL'] && !app.isPackaged
        ? { 'Access-Control-Allow-Origin': process.env['ELECTRON_RENDERER_URL'] }
        : {}),
    });
  });
}
