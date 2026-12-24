import type { Pista } from '@shared/types';
import { Emisor } from '../emitter';
import type { Reproductor } from '../player';

/** Less than this does not count as a listen on any service. */
const DURACION_MINIMA_MS = 30_000;
const MAXIMO_NECESARIO_MS = 4 * 60_000;

/**
 * Milliseconds that do not advance while the computer is suspended. With the normal time, closing the laptop
 * lid overnight would count as eight hours of that song.
 */
const cronometro = (): number => performance.now();

export interface Escucha {
  pista: Pista;
  /** When it started playing. */
  inicio: number;
  /** Time it has really been playing, without pauses or jumps. */
  escuchadoMs: number;
}

/** Last.fm's rule, which everyone follows: half the song or four minutes. */
export function tiempoNecesario(duracionMs: number): number | null {
  if (duracionMs > 0 && duracionMs <= DURACION_MINIMA_MS) return null;
  return duracionMs > 0 ? Math.min(duracionMs / 2, MAXIMO_NECESARIO_MS) : MAXIMO_NECESARIO_MS;
}

interface Eventos {
  /** A song starts playing, or resumes after a pause. */
  suena: { pista: Pista; inicio: number };
  /** It is paused or stopped. */
  calla: undefined;
  /** Enough has been heard to count it. Once per playback. */
  escuchada: Escucha;
  /** It ends or the song changes. */
  fin: Escucha;
}

/** Measures how long each song plays. A single timer, for the moment when it should be counted. */
export class Oyente extends Emisor<Eventos> {
  #pista: Pista | null = null;
  #inicio = 0;
  #acumulado = 0;
  /** Since when it has been playing. Null while paused and while loading. */
  #desde: number | null = null;
  /** Whether it was announced as playing. A network hiccup does not make it silent. */
  #anunciada = false;
  #contada = false;
  #reloj: NodeJS.Timeout | null = null;
  readonly #cancelar: (() => void)[];

  constructor(private readonly reproductor: Reproductor) {
    super();
    this.#cancelar = [
      reproductor.al('pista', (pista) => this.#cambiar(pista)),
      reproductor.al('estado', ({ estado, pista }) => {
        // MusicKit completes the data (duration, cover) a moment after starting.
        if (pista && this.#pista?.id === pista.id) this.#pista = pista;
        if (estado === 'reproduciendo') this.#arrancar();
        else if (estado === 'cargando') this.#esperar();
        else this.#parar();
      }),
      reproductor.al('salto', (ms) => {
        // Repeating the same song: it goes back to the start once it had already been counted.
        if (ms < 2000 && this.#contada) this.#cambiar(this.reproductor.estado.pista);
      }),
    ];
    this.#cambiar(reproductor.estado.pista);
  }

  get actual(): { pista: Pista; inicio: number } | null {
    return this.#pista && this.#anunciada ? { pista: this.#pista, inicio: this.#inicio } : null;
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    this.#terminar();
  }

  get #escuchado(): number {
    return this.#acumulado + (this.#desde === null ? 0 : cronometro() - this.#desde);
  }

  #cambiar(pista: Pista | null): void {
    this.#terminar();
    this.#pista = pista;
    this.#acumulado = 0;
    this.#contada = false;
    this.#inicio = Date.now();
    if (this.reproductor.estado.estado === 'reproduciendo') this.#arrancar();
  }

  #arrancar(): void {
    if (!this.#pista) return;
    if (this.#desde === null) {
      if (this.#acumulado === 0) this.#inicio = Date.now();
      this.#desde = cronometro();
    }
    if (!this.#anunciada) {
      this.#anunciada = true;
      this.emitir('suena', { pista: this.#pista, inicio: this.#inicio });
    }
    this.#programar();
  }

  /** While loading nothing plays: that time does not count as heard. */
  #esperar(): void {
    this.#acumulado = this.#escuchado;
    this.#desde = null;
    if (this.#reloj) clearTimeout(this.#reloj);
    this.#reloj = null;
  }

  #parar(): void {
    this.#esperar();
    if (!this.#anunciada) return;
    this.#anunciada = false;
    this.emitir('calla', undefined);
  }

  #programar(): void {
    if (this.#reloj) clearTimeout(this.#reloj);
    this.#reloj = null;
    const necesario = this.#pista ? tiempoNecesario(this.#pista.duracionMs) : null;
    if (this.#contada || necesario === null) return;
    this.#reloj = setTimeout(
      () => {
        this.#reloj = null;
        if (!this.#pista) return;
        this.#contada = true;
        this.emitir('escuchada', { pista: this.#pista, inicio: this.#inicio, escuchadoMs: this.#escuchado });
      },
      Math.max(0, necesario - this.#escuchado),
    );
  }

  #terminar(): void {
    const pista = this.#pista;
    const escuchadoMs = this.#escuchado;
    const sonaba = this.#anunciada;
    this.#esperar();
    this.#acumulado = 0;
    this.#anunciada = false;
    if (pista && escuchadoMs > 0) this.emitir('fin', { pista, inicio: this.#inicio, escuchadoMs });
    if (sonaba) this.emitir('calla', undefined);
  }
}
