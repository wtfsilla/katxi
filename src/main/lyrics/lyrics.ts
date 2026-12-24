import { createHash } from 'node:crypto';
import type { Letra, LetraFuente } from '@shared/lyrics';
import { leerLrc } from '@shared/lyrics';
import type { Pista } from '@shared/types';
import type { BaseDatos } from '../database';
import { crearRegistro } from '../log';
import { letraSimulada } from './demo';
import type { Pedir, RegistroLrclib } from './lrclib';
import { buscarEnLrclib } from './lrclib';

const registro = crearRegistro('lyrics');
/** What was not there may appear: LRCLIB is filled in by people. */
const CADUCA_SIN_LETRA_MS = 3 * 86_400_000;

/** The same song on Apple and in a local file shares lyrics and offset. */
export function claveLetra(pista: Pista): string {
  const partes = [pista.titulo, pista.artista, String(Math.round(pista.duracionMs / 1000))];
  return createHash('sha1').update(partes.join('\u0000').toLowerCase()).digest('hex');
}

type Contenido = Omit<Letra, 'clave' | 'desfaseMs'>;

const sinLetra = (estado: Letra['estado'], origen: Letra['origen'] = null): Contenido => ({
  estado,
  origen,
  lineas: [],
  texto: '',
});

function deLrclib(dato: RegistroLrclib | null): Contenido {
  if (!dato) return sinLetra('no-hay');
  if (dato.instrumental) return sinLetra('instrumental', 'lrclib');
  const lineas = leerLrc(dato.syncedLyrics ?? '');
  const texto = dato.plainLyrics?.trim() || lineas.map((l) => l.texto).join('\n');
  return { estado: lineas.length > 0 || texto ? 'hay' : 'no-hay', origen: 'lrclib', lineas, texto };
}

export interface OpcionesLetras {
  db: BaseDatos;
  pedir: Pedir;
  base?: string | undefined;
  /** Lyrics given by the song's source (Apple Music has its own). */
  deFuente?: (pista: Pista) => Promise<LetraFuente | null>;
  /** Lyrics stored next to the music file, if the track is local. */
  local?: (pista: Pista) => Promise<string | null>;
}

export interface PeticionLetra {
  /** LRCLIB may be queried. */
  conInternet?: boolean;
  /** What to look at first if the source also has lyrics. */
  preferida?: 'lrclib' | 'apple';
  /** Forgets what was known: someone has asked to search again. */
  otraVez?: boolean;
}

/**
 * Looks for lyrics. Those that come with the file prevail; then LRCLIB and the source's own, in the chosen
 * order: the first one with times wins and, if none has them, whatever there is.
 */
export class Letras {
  readonly #enCurso = new Map<string, Promise<Letra>>();
  /** Apple's stay in memory and never on disk. */
  readonly #deFuente = new Map<string, Contenido>();

  constructor(private readonly opciones: OpcionesLetras) {}

  async de(pista: Pista, peticion: PeticionLetra = {}): Promise<Letra> {
    const clave = claveLetra(pista);
    if (peticion.otraVez) {
      this.#enCurso.delete(clave);
      this.#deFuente.delete(clave);
      this.opciones.db.ejecutar('DELETE FROM letras WHERE clave = ?', clave);
    }
    let busqueda = this.#enCurso.get(clave);
    if (!busqueda) {
      busqueda = this.#buscar(pista, clave, peticion);
      const mia = busqueda;
      this.#enCurso.set(clave, mia);
      void mia.finally(() => {
        if (this.#enCurso.get(clave) === mia) this.#enCurso.delete(clave);
      });
    }
    return { ...(await busqueda), desfaseMs: this.#desfase(clave) };
  }

  ponerDesfase(clave: string, ms: number): void {
    const { db } = this.opciones;
    if (ms === 0) db.ejecutar('DELETE FROM desfases WHERE clave = ?', clave);
    else db.ejecutar('INSERT OR REPLACE INTO desfases (clave, ms) VALUES (?, ?)', clave, Math.round(ms));
  }

  async #buscar(pista: Pista, clave: string, peticion: PeticionLetra): Promise<Letra> {
    const base = { clave, desfaseMs: 0 };
    if (pista.fuente === 'simulada') return { ...base, ...letraSimulada(pista) };
    const propia = await this.opciones.local?.(pista);
    if (propia) {
      const lineas = leerLrc(propia);
      const texto = lineas.length > 0 ? lineas.map((l) => l.texto).join('\n') : propia;
      return { ...base, estado: 'hay', origen: 'archivo', lineas, texto };
    }
    const { conInternet = true, preferida = 'lrclib' } = peticion;
    const lrclib = (): Promise<Contenido> => this.#deLrclib(pista, clave, conInternet);
    const fuente = (): Promise<Contenido> => this.#deLaFuente(pista, clave);
    const halladas: Contenido[] = [];
    for (const mirar of preferida === 'apple' ? [fuente, lrclib] : [lrclib, fuente]) {
      const hallada = await mirar();
      if (hallada.lineas.length > 0) return { ...base, ...hallada };
      halladas.push(hallada);
    }
    // None with times. A "there are none" says more than a failure only if nobody failed.
    const [mejor = sinLetra('no-hay')] = (
      ['hay', 'instrumental', 'error', 'desactivada', 'no-hay'] as const
    ).flatMap((estado) => halladas.filter((h) => h.estado === estado));
    return { ...base, ...mejor };
  }

  async #deLaFuente(pista: Pista, clave: string): Promise<Contenido> {
    const guardada = this.#deFuente.get(clave);
    if (guardada) return guardada;
    const hallada = await this.opciones.deFuente?.(pista).catch(() => null);
    if (!hallada) return sinLetra('no-hay');
    const { lineas, sincronizada } = hallada;
    const contenido: Contenido = {
      estado: 'hay',
      origen: 'apple',
      lineas: sincronizada ? lineas : [],
      texto: lineas.map((l) => l.texto).join('\n'),
    };
    this.#deFuente.set(clave, contenido);
    // A handful is enough to go back and forth in the queue.
    const [vieja] = this.#deFuente.keys();
    if (this.#deFuente.size > 60 && vieja) this.#deFuente.delete(vieja);
    return contenido;
  }

  async #deLrclib(pista: Pista, clave: string, conInternet: boolean): Promise<Contenido> {
    const guardada = this.#leerCache(clave);
    if (guardada) return guardada;
    if (!conInternet) return sinLetra('desactivada');
    try {
      const hallada = deLrclib(await buscarEnLrclib(pista, this.opciones.pedir, this.opciones.base));
      this.opciones.db.ejecutar(
        'INSERT OR REPLACE INTO letras (clave, datos, momento) VALUES (?, ?, ?)',
        clave,
        JSON.stringify(hallada),
        Date.now(),
      );
      return hallada;
    } catch (error) {
      registro.aviso('could not query LRCLIB', error instanceof Error ? error.message : error);
      return sinLetra('error');
    }
  }

  #leerCache(clave: string): Contenido | null {
    const fila = this.opciones.db.una<{ datos: string; momento: number }>(
      'SELECT datos, momento FROM letras WHERE clave = ?',
      clave,
    );
    if (!fila) return null;
    const datos = JSON.parse(fila.datos) as Contenido;
    const caducada = datos.estado === 'no-hay' && Date.now() - fila.momento > CADUCA_SIN_LETRA_MS;
    return caducada ? null : datos;
  }

  #desfase(clave: string): number {
    return this.opciones.db.una<{ ms: number }>('SELECT ms FROM desfases WHERE clave = ?', clave)?.ms ?? 0;
  }
}
