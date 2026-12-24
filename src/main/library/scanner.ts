import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { parseFile, selectCover } from 'music-metadata';
import type { FilaPista } from './tags';
import { EXTENSIONES, filaDe } from './tags';

/**
 * Separate process that walks the folders and reads the tags. When done it exits and returns all its memory;
 * meanwhile, the interface does not even notice.
 */
export interface EncargoEscaner {
  carpetas: string[];
  /** What is already known. What has not changed is not read again. */
  conocidas: [ruta: string, mtime: number, tamano: number, conCaratula: boolean][];
  carpetaCaratulas: string;
}

export type InformeEscaner =
  | { tipo: 'progreso'; hechas: number; total: number }
  | { tipo: 'lote'; pistas: FilaPista[] }
  | { tipo: 'fin'; desaparecidas: string[]; inaccesibles: string[]; ilegibles: string[] };

const TAMANO_LOTE = 60;
const SIMULTANEAS = 4;
const NOMBRES_CARATULA = /^(cover|folder|front|portada|caratula|carátula|album|albumart)\.(jpe?g|png|webp)$/i;

interface Hallada {
  ruta: string;
  mtime: number;
  tamano: number;
}

async function* recorrer(
  raiz: string,
  visitadas: Set<string>,
  alFallar: (ruta: string) => void = () => {},
): AsyncGenerator<Hallada> {
  // A link pointing to a parent folder must not go round forever.
  const real = await realpath(raiz).catch(() => null);
  if (real && visitadas.has(real)) return;
  if (real) visitadas.add(real);
  // No permission, or a name in an old encoding, which cannot even be requested.
  const entradas = real ? await readdir(raiz, { withFileTypes: true }).catch(() => null) : null;
  if (!entradas) {
    alFallar(raiz);
    return;
  }
  for (const entrada of entradas) {
    if (entrada.name.startsWith('.')) continue;
    const ruta = join(raiz, entrada.name);
    if (entrada.isDirectory()) {
      yield* recorrer(ruta, visitadas, alFallar);
    } else if (entrada.isFile() || entrada.isSymbolicLink()) {
      const datos = await stat(ruta).catch(() => null);
      if (datos?.isDirectory()) yield* recorrer(ruta, visitadas, alFallar);
      else if (EXTENSIONES.has(extname(entrada.name).toLowerCase())) {
        if (datos?.isFile()) yield { ruta, mtime: Math.round(datos.mtimeMs), tamano: datos.size };
        else if (!datos) alFallar(ruta);
      }
    }
  }
}

/** Saves the image only once even if every song in the album carries it. */
class Caratulas {
  readonly #deCarpeta = new Map<string, Promise<string | null>>();
  readonly #guardadas = new Set<string>();

  constructor(private readonly carpeta: string) {}

  async guardar(datos: Uint8Array, tipo: string): Promise<string | null> {
    const extension = /png/i.test(tipo) ? 'png' : /webp/i.test(tipo) ? 'webp' : 'jpg';
    const nombre = `${createHash('sha1').update(datos).digest('hex')}.${extension}`;
    if (this.#guardadas.has(nombre)) return nombre;
    this.#guardadas.add(nombre);
    const fichero = join(this.carpeta, nombre);
    const existe = await access(fichero).then(
      () => true,
      () => false,
    );
    if (!existe) await writeFile(fichero, datos);
    return nombre;
  }

  /** `cover.jpg` and the like, next to the song or in the folder above (CD1, CD2…). */
  deCarpeta(carpeta: string): Promise<string | null> {
    let busqueda = this.#deCarpeta.get(carpeta);
    if (!busqueda) this.#deCarpeta.set(carpeta, (busqueda = this.#buscar(carpeta)));
    return busqueda;
  }

  async #buscar(carpeta: string): Promise<string | null> {
    for (const donde of [carpeta, dirname(carpeta)]) {
      const nombres = (await readdir(donde).catch(() => [])).filter((n) => NOMBRES_CARATULA.test(n)).sort();
      const [nombre] = nombres;
      if (!nombre) continue;
      const datos = await readFile(join(donde, nombre)).catch(() => null);
      if (datos) return this.guardar(new Uint8Array(datos), nombre);
    }
    return null;
  }
}

async function leer(hallada: Hallada, caratulas: Caratulas): Promise<FilaPista> {
  const { ruta } = hallada;
  let datos = await parseFile(ruta, { duration: false });
  // An MP3 without a duration header has to be read in full.
  if (!datos.format.duration) datos = await parseFile(ruta, { duration: true });
  // A file with a music extension that is not music may give no error, but no duration either.
  if (!datos.format.duration) throw new Error('no recognizable audio');
  const imagen = selectCover(datos.common.picture);
  const caratula = imagen
    ? await caratulas.guardar(imagen.data, imagen.format)
    : await caratulas.deCarpeta(dirname(ruta));
  return filaDe(ruta, hallada, datos, caratula);
}

/** Music in a folder and those inside it, in the order Dolphin would show it. */
export async function musicaDe(carpeta: string): Promise<string[]> {
  const rutas: string[] = [];
  for await (const { ruta } of recorrer(carpeta, new Set())) rutas.push(ruta);
  return rutas.sort(new Intl.Collator('es', { numeric: true }).compare);
}

/** Reads a single file, to open it without it being in the library. */
export async function leerSuelta(ruta: string, carpetaCaratulas: string): Promise<FilaPista> {
  await mkdir(carpetaCaratulas, { recursive: true });
  const { mtimeMs, size } = await stat(ruta);
  return leer({ ruta, mtime: Math.round(mtimeMs), tamano: size }, new Caratulas(carpetaCaratulas));
}

export async function escanear(
  { carpetas, conocidas, carpetaCaratulas }: EncargoEscaner,
  informar: (informe: InformeEscaner) => void,
): Promise<void> {
  await mkdir(carpetaCaratulas, { recursive: true });
  const previas = new Map(conocidas.map(([ruta, ...previa]) => [ruta, previa]));
  const vistas = new Set<string>();
  const inaccesibles: string[] = [];
  const ilegibles: string[] = [];
  const pendientes: Hallada[] = [];
  const visitadas = new Set<string>();
  const caratulas = new Caratulas(carpetaCaratulas);

  for (const carpeta of carpetas) {
    // An unmounted disk does not mean the music has been deleted.
    const vacia = (await readdir(carpeta).catch(() => [])).length === 0;
    if (vacia) {
      inaccesibles.push(carpeta);
      continue;
    }
    for await (const hallada of recorrer(carpeta, visitadas, (ruta) => ilegibles.push(ruta))) {
      vistas.add(hallada.ruta);
      const [mtime, tamano, conCaratula] = previas.get(hallada.ruta) ?? [];
      const igual = mtime === hallada.mtime && tamano === hallada.tamano;
      // The song is the same, but someone has left a `cover.jpg` beside it.
      if (!igual || (!conCaratula && (await caratulas.deCarpeta(dirname(hallada.ruta)))))
        pendientes.push(hallada);
    }
  }

  let lote: FilaPista[] = [];
  let hechas = 0;
  const soltar = (): void => {
    if (lote.length > 0) informar({ tipo: 'lote', pistas: lote });
    lote = [];
    informar({ tipo: 'progreso', hechas, total: pendientes.length });
  };
  informar({ tipo: 'progreso', hechas: 0, total: pendientes.length });

  let siguiente = 0;
  const trabajar = async (): Promise<void> => {
    for (let hallada = pendientes[siguiente++]; hallada; hallada = pendientes[siguiente++]) {
      try {
        lote.push(await leer(hallada, caratulas));
      } catch {
        ilegibles.push(hallada.ruta);
      }
      hechas += 1;
      if (hechas % TAMANO_LOTE === 0) soltar();
    }
  };
  await Promise.all(Array.from({ length: SIMULTANEAS }, trabajar));
  soltar();

  const dentroDe = (ruta: string, carpeta: string): boolean => ruta.startsWith(`${carpeta}/`);
  const desaparecidas = [...previas.keys()].filter(
    (ruta) => !vistas.has(ruta) && !inaccesibles.some((carpeta) => dentroDe(ruta, carpeta)),
  );
  informar({ tipo: 'fin', desaparecidas, inaccesibles, ilegibles: ilegibles.sort() });
}
