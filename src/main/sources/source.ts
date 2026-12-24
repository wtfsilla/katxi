import type { LetraFuente } from '@shared/lyrics';
import type { Cola, EstadoReproduccion, IdFuente, Mensaje, ModoRepetir, Pista } from '@shared/types';
import { COLA_VACIA, estadoInicial, posicionEn } from '@shared/types';
import type { ModoAbrir, Resultado } from '@shared/search';
import { Emisor } from '../emitter';

/** What a source tells about itself. Mute is kept by the player. */
export type EstadoFuente = Omit<EstadoReproduccion, 'silenciado'>;

export interface EventosFuente {
  /** Something changed that is not just time going by. */
  estado: EstadoFuente;
  cola: Cola;
  /** Position jump: by hand or because the real measure does not match the calculated one. */
  salto: number;
  /** The song reached its end by itself. It is said once it is known what comes next, if anything. */
  acaba: undefined;
  mensaje: Mensaje;
}

/**
 * Interface common to every music source. MPRIS, the tray, the miniplayer, the lyrics, etc. only know this:
 * they never talk to Apple or to the files.
 */
export abstract class Fuente extends Emisor<EventosFuente> {
  abstract readonly id: IdFuente;
  #estado: EstadoFuente | null = null;
  #cola: Cola = COLA_VACIA;

  get estado(): EstadoFuente {
    this.#estado ??= estadoInicial(this.id);
    return this.#estado;
  }

  get cola(): Cola {
    return this.#cola;
  }

  get posicionMs(): number {
    return posicionEn(this.estado);
  }

  abstract reproducir(): void;
  abstract pausar(): void;
  abstract detener(): void;
  abstract siguiente(): void;
  abstract anterior(): void;
  abstract posicionar(ms: number): void;
  abstract ponerVolumen(valor: number): void;
  abstract ponerAleatorio(activo: boolean): void;
  abstract ponerRepetir(modo: ModoRepetir): void;
  abstract irA(idCola: string): void;
  abstract quitarDeCola(idCola: string): void;
  /** Removes what comes after what is playing. */
  abstract vaciarCola(): void;
  abstract moverEnCola(idCola: string, destino: number): void;
  /** Searches this source. For quick search: few results, and fast. */
  abstract buscar(texto: string): Promise<Resultado[]>;
  /** Plays a result, or adds it to the queue. */
  abstract abrir(resultado: Resultado, modo: ModoAbrir): void;
  /** Marks or unmarks what is playing. Only called if `estado.favorita` is not null. */
  abstract ponerFavorita(activo: boolean): void;
  /** Lyrics of a song, if the source has them. */
  async letra(_pista: Pista): Promise<LetraFuente | null> {
    return null;
  }
  /** Whether it is playing or about to. It is what the play/pause key looks at. */
  get sonando(): boolean {
    return this.estado.estado === 'reproduciendo' || this.estado.estado === 'cargando';
  }
  /** It was asked to pause and has not confirmed yet: if it says it is playing, that is from before. */
  get callando(): boolean {
    return false;
  }
  /**
   * Measures again where it is, if that depends on someone outside. When the computer wakes up, for example.
   */
  releer(): void {}
  /** Releases timers, windows and listeners. */
  abstract cerrar(): void;

  protected actualizar(cambio: Partial<EstadoFuente>): void {
    this.#estado = { ...this.estado, ...cambio };
    this.emitir('estado', this.#estado);
  }

  protected actualizarCola(cola: Cola): void {
    this.#cola = cola;
    this.emitir('cola', cola);
  }
}
