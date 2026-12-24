/** Lyrics and their LRC format. Pure logic, shared by the interface and the main process. */

export interface LineaLetra {
  ms: number;
  texto: string;
  /** When each word (or syllable) is sung, if known. Together they make up the text, spaces included. */
  palabras?: Palabra[];
}

export interface Palabra {
  ms: number;
  texto: string;
}

export type OrigenLetra = 'lrclib' | 'apple' | 'archivo' | 'demostracion';

/** Lyrics given by the song's own source. */
export interface LetraFuente {
  lineas: LineaLetra[];
  /** The line times are real. */
  sincronizada: boolean;
}

export interface Letra {
  /** Identifies the song to save its offset. */
  clave: string;
  estado: 'hay' | 'no-hay' | 'instrumental' | 'error' | 'desactivada';
  origen: OrigenLetra | null;
  /** Timed lines, in order. Empty if there is only text. */
  lineas: LineaLetra[];
  /** Text without sync. */
  texto: string;
  /** Positive: the lyrics are delayed. */
  desfaseMs: number;
}

const MARCA_PALABRA = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const enMs = (minutos = '0', segundos = '0', fraccion = '0'): number =>
  Number(minutos) * 60_000 + Number(segundos) * 1000 + Number(fraccion.padEnd(3, '0'));

/**
 * The `<mm:ss.xx>` marks go before each word. The first may lack one: it starts with the line. The last may
 * stand alone: it says when it ends.
 */
function palabrasDe(linea: string, inicio: number, ajuste: number): Palabra[] {
  const cuerpo = linea.replace(MARCA, '').trim();
  const marcas = [...cuerpo.matchAll(MARCA_PALABRA)];
  if (marcas.length === 0) return [];
  const trozos = [
    { ms: inicio, texto: cuerpo.slice(0, marcas[0]?.index) },
    ...marcas.map((marca, i) => ({
      ms: Math.max(0, enMs(marca[1], marca[2], marca[3]) - ajuste),
      texto: cuerpo.slice(marca.index + marca[0].length, marcas[i + 1]?.index),
    })),
  ];
  return trozos
    .map(({ ms, texto }) => ({ ms, texto: texto.replace(/\s+/g, ' ') }))
    .filter(({ texto }) => texto.trim());
}

const MARCA = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Reads an LRC. Accepts several marks per line, `[offset:]` and per-word marks (`<mm:ss.xx>`). Empty lines
 * are kept: they are the silences.
 */
export function leerLrc(contenido: string): LineaLetra[] {
  const lineas: LineaLetra[] = [];
  // In LRC, a positive offset brings the lyrics FORWARD.
  const ajuste = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(contenido)?.[1] ?? 0);
  for (const linea of contenido.split(/\r?\n/)) {
    const marcas = [...linea.matchAll(MARCA)];
    if (marcas.length === 0) continue;
    const texto = linea.replace(MARCA, '').replace(MARCA_PALABRA, '').replace(/\s+/g, ' ').trim();
    for (const [, minutos, segundos, fraccion] of marcas) {
      const ms = Math.max(0, enMs(minutos, segundos, fraccion) - ajuste);
      // A repeated line only carries the times of one of its occurrences.
      const palabras = marcas.length === 1 ? palabrasDe(linea, ms, ajuste) : [];
      lineas.push({ ms, texto, ...(palabras.length > 1 ? { palabras } : {}) });
    }
  }
  return lineas.sort((a, b) => a.ms - b.ms);
}

/** Index of the line for `ms`, or -1 if none has started yet. */
export function lineaEn(lineas: readonly LineaLetra[], ms: number): number {
  let bajo = 0;
  let alto = lineas.length - 1;
  let hallada = -1;
  while (bajo <= alto) {
    const medio = (bajo + alto) >> 1;
    if ((lineas[medio]?.ms ?? 0) <= ms) {
      hallada = medio;
      bajo = medio + 1;
    } else {
      alto = medio - 1;
    }
  }
  return hallada;
}
