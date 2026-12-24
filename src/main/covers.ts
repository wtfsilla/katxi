import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeImage, net } from 'electron';
import type { Pista } from '@shared/types';
import { recurso } from './resources';
import { crearRegistro } from './log';
import { rutas } from './paths';

const registro = crearRegistro('covers');
const carpeta = join(rutas.cache, 'caratulas');
/** Originals taken from the music files. They are not a cache: reading them again requires a scan. */
export const carpetaLocales = join(rutas.datos, 'caratulas');
const DIAS_CACHE = 45;

/** Downloads in progress: the interface, MPRIS and notifications ask for the same one at once. */
const enCurso = new Map<string, Promise<string | null>>();

/** Only Apple's image store: this is not a proxy for just any address. */
export function esCaratulaRemota(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'mzstatic.com' || hostname.endsWith('.mzstatic.com'));
  } catch {
    return false;
  }
}

/** Apple serves each cover at the size the address says. */
export const conTamano = (url: string, lado: number): string =>
  url.replace(/\/\d+x\d+([a-z-]*)\.(jpg|png|webp)$/i, `/${lado}x${lado}$1.$2`);

export async function descargarCaratula(url: string, lado: number): Promise<string | null> {
  if (!esCaratulaRemota(url)) return null;
  const direccion = conTamano(url, lado);
  const fichero = join(carpeta, `${createHash('sha1').update(direccion).digest('hex')}.jpg`);
  if (existsSync(fichero)) {
    const ahora = new Date();
    utimes(fichero, ahora, ahora).catch(() => {});
    return fichero;
  }
  const previa = enCurso.get(fichero);
  if (previa) return previa;
  const descarga = (async () => {
    try {
      const respuesta = await net.fetch(direccion, { signal: AbortSignal.timeout(15_000) });
      if (!respuesta.ok) return null;
      await mkdir(carpeta, { recursive: true });
      const temporal = `${fichero}.${process.pid}`;
      await writeFile(temporal, new Uint8Array(await respuesta.arrayBuffer()));
      await rename(temporal, fichero);
      return fichero;
    } catch (error) {
      registro.depurar('no se pudo descargar una carátula', error);
      return null;
    }
  })().finally(() => enCurso.delete(fichero));
  enCurso.set(fichero, descarga);
  return descarga;
}

/** File on disk for a cover, for those who do not understand `katxi://` (MPRIS, notifications). */
export const ficheroCaratula = async (pista: Pista, lado = 512): Promise<string | null> =>
  pista.caratula ? ficheroDeCaratula(pista.caratula, lado) : null;

export async function ficheroDeCaratula(caratula: string, lado: number): Promise<string | null> {
  if (caratula.startsWith('https://')) return descargarCaratula(caratula, lado);
  const direccion = new URL(caratula);
  direccion.searchParams.set('t', String(lado));
  return ficheroPropio(direccion);
}

/**
 * Resolves `katxi://app/caratula/<type>/<key>`. Same origin as the interface: that way it can read its
 * colors.
 */
export async function ficheroPropio(url: URL): Promise<string | null> {
  const [, , tipo, clave] = url.pathname.split('/');
  if (tipo === 'simulada' && clave && /^[a-z]+$/.test(clave)) return recurso('demo', `${clave}.jpg`);
  const lado = Math.min(1400, Math.max(64, Number(url.searchParams.get('t')) || 512));
  if (tipo === 'remota') return descargarCaratula(url.searchParams.get('u') ?? '', lado);
  if (tipo === 'local' && clave && /^[0-9a-f]{40}\.(jpg|png|webp)$/.test(clave))
    return miniatura(clave, lado);
  return null;
}

let turnoMiniaturas: Promise<unknown> = Promise.resolve();

/** Reduced version of a local cover: some are 3000 pixels wide and a screen shows a hundred. */
async function miniatura(nombre: string, lado: number): Promise<string | null> {
  const original = join(carpetaLocales, nombre);
  const reducida = join(carpeta, `${nombre.slice(0, 40)}-${lado}.jpg`);
  if (existsSync(reducida)) return reducida;
  // One at a time and giving way: reducing an image keeps the main process busy.
  const tarea = turnoMiniaturas.then(async () => {
    if (existsSync(reducida)) return reducida;
    await new Promise((listo) => setImmediate(listo));
    const imagen = nativeImage.createFromPath(original);
    const { width, height } = imagen.getSize();
    // A format it cannot read, or already small: the original will do.
    if (imagen.isEmpty() || Math.max(width, height) <= lado) return existsSync(original) ? original : null;
    const escala = width < height ? { width: lado } : { height: lado };
    await mkdir(carpeta, { recursive: true });
    await writeFile(reducida, new Uint8Array(imagen.resize({ ...escala, quality: 'best' }).toJPEG(86)));
    return reducida;
  });
  turnoMiniaturas = tarea.catch(() => null);
  return tarea;
}

/** Deletes covers that have not been used for weeks. */
export async function limpiarCaratulas(dias = DIAS_CACHE): Promise<void> {
  const limite = Date.now() - dias * 86_400_000;
  const ficheros = await readdir(carpeta).catch(() => []);
  for (const nombre of ficheros) {
    const fichero = join(carpeta, nombre);
    const datos = await stat(fichero).catch(() => null);
    if (datos && datos.mtimeMs < limite) await unlink(fichero).catch(() => {});
  }
}
