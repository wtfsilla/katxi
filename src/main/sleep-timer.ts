import type { EstadoTemporizador, PeticionTemporizador } from '@shared/types';
import { Emisor } from './emitter';
import { crearRegistro } from './log';
import type { Reproductor } from './player';

const registro = crearRegistro('timer');
const FUNDIDO_MS = 12_000;
const PASO_MS = 200;

/** Stops the music after a while or when the song ends, lowering the volume little by little. */
export class Temporizador extends Emisor<{ cambio: EstadoTemporizador }> {
  #estado: EstadoTemporizador = { tipo: 'apagado' };
  #reloj: NodeJS.Timeout | null = null;
  #fundido: NodeJS.Timeout | null = null;
  readonly #cancelar: (() => void)[];

  constructor(
    private readonly reproductor: Reproductor,
    private readonly suspender: () => void,
  ) {
    super();
    const alCambiar = (): void => {
      if (this.#estado.tipo === 'cancion') this.#cumplir();
    };
    // "When the song ends": as soon as another starts, or when it ends and none follows or it repeats.
    this.#cancelar = [reproductor.al('pista', alCambiar), reproductor.al('acaba', alCambiar)];
  }

  get estado(): EstadoTemporizador {
    return this.#estado;
  }

  poner(peticion: PeticionTemporizador): void {
    this.#limpiar();
    if (peticion.tipo === 'minutos') {
      const duracion = peticion.minutos * 60_000;
      this.#cambiar({ tipo: 'hora', fin: Date.now() + duracion, suspender: peticion.suspender });
      this.#reloj = setTimeout(() => this.#fundir(), Math.max(0, duracion - FUNDIDO_MS));
    } else if (peticion.tipo === 'cancion') {
      this.#cambiar({ tipo: 'cancion', suspender: peticion.suspender });
    } else {
      this.#cambiar({ tipo: 'apagado' });
    }
  }

  /**
   * After a suspension: if the time has passed, it is carried out; if not, what is really left is waited for.
   */
  revisar(): void {
    if (this.#estado.tipo !== 'hora' || this.#fundido) return;
    const falta = this.#estado.fin - Date.now();
    if (this.#reloj) clearTimeout(this.#reloj);
    this.#reloj = null;
    // The computer already went to sleep and someone just woke it up: it is not suspended again.
    if (falta <= 0) this.#cumplir(false);
    else this.#reloj = setTimeout(() => this.#fundir(), Math.max(0, falta - FUNDIDO_MS));
  }

  cerrar(): void {
    this.#limpiar();
    for (const cancelar of this.#cancelar) cancelar();
  }

  #fundir(): void {
    const inicio = Date.now();
    this.#fundido = setInterval(() => {
      const parte = (Date.now() - inicio) / FUNDIDO_MS;
      if (parte >= 1) this.#cumplir();
      else this.reproductor.atenuar((1 - parte) ** 2);
    }, PASO_MS);
  }

  #cumplir(puedeSuspender = true): void {
    const suspender = puedeSuspender && this.#estado.tipo !== 'apagado' && this.#estado.suspender;
    registro.info('time is up: pausing the music');
    this.reproductor.ejecutar({ tipo: 'pausar' });
    this.#limpiar();
    this.#cambiar({ tipo: 'apagado' });
    if (suspender) this.suspender();
  }

  #limpiar(): void {
    if (this.#reloj) clearTimeout(this.#reloj);
    if (this.#fundido) clearInterval(this.#fundido);
    this.#reloj = null;
    if (this.#fundido) this.reproductor.atenuar(1);
    this.#fundido = null;
  }

  #cambiar(estado: EstadoTemporizador): void {
    this.#estado = estado;
    this.emitir('cambio', estado);
  }
}
