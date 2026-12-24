import type { ModoAbrir, Resultado } from '@shared/search';
import type { LetraFuente } from '@shared/lyrics';
import type { Orden } from '@shared/commands';
import type { Cola, EstadoReproduccion, IdFuente, Mensaje, ModoRepetir, Pista } from '@shared/types';
import { COLA_VACIA, estadoInicial } from '@shared/types';
import { Emisor } from './emitter';
import type { Fuente } from './sources/source';
import { crearRegistro } from './log';

const registro = crearRegistro('player');

export interface EventosReproductor {
  estado: EstadoReproduccion;
  cola: Cola;
  /** Another song (or none) started. */
  pista: Pista | null;
  salto: number;
  /** The song reached its end by itself, whether another follows, it repeats or there is none left. */
  acaba: undefined;
  fuente: IdFuente;
  mensaje: Mensaje;
}

export interface Modos {
  aleatorio: boolean;
  repetir: ModoRepetir;
}

/** What is remembered from one time to the next. */
export interface Ajustes extends Modos {
  volumen: number;
}

/**
 * Gathers the sources and offers a single face to everything else. Only one source plays at a time: if
 * another starts (for example, because play is pressed on Apple's page), the previous one pauses and the new
 * one takes over.
 */
export class Reproductor extends Emisor<EventosReproductor> {
  readonly #fuentes = new Map<IdFuente, Fuente>();
  #activa: Fuente | null = null;
  #volumen: number;
  /** One for all sources, like the volume: otherwise, clicking on another would lose it. */
  #modos: Modos;
  #repartiendo = false;
  #silenciado = false;
  /** Temporary factor for the timer's fade; it does not change the chosen volume. */
  #atenuacion = 1;
  #claveAnterior = '';

  constructor(
    volumen: number,
    private readonly alCambiar: (ajustes: Partial<Ajustes>) => void = () => {},
    modos: Modos = { aleatorio: false, repetir: 'no' },
  ) {
    super();
    this.#volumen = volumen;
    this.#modos = { aleatorio: modos.aleatorio, repetir: modos.repetir };
  }

  get fuentes(): IdFuente[] {
    return [...this.#fuentes.keys()];
  }

  get activa(): Fuente | null {
    return this.#activa;
  }

  get estado(): EstadoReproduccion {
    const base = this.#activa?.estado ?? estadoInicial('apple');
    return { ...base, volumen: this.#volumen, silenciado: this.#silenciado };
  }

  get cola(): Cola {
    return this.#activa?.cola ?? COLA_VACIA;
  }

  get posicionMs(): number {
    return this.#activa?.posicionMs ?? 0;
  }

  registrar(fuente: Fuente): void {
    this.#fuentes.set(fuente.id, fuente);
    fuente.ponerVolumen(this.#volumenEfectivo());
    this.#aplicarModos(fuente);
    let sonaba = false;
    fuente.al('estado', (estado) => {
      this.#recogerModos(fuente, estado);
      const suena = estado.estado === 'reproduciendo';
      const empieza = suena && !sonaba;
      sonaba = suena;
      if (fuente !== this.#activa) {
        // It has to start: after being asked to stop, Apple's page may still repeat that it is playing.
        if (empieza && !fuente.callando) this.elegir(fuente.id);
        return;
      }
      this.#recogerVolumen(estado.volumen);
      this.#publicar();
    });
    fuente.al('cola', (cola) => {
      if (fuente === this.#activa) this.emitir('cola', cola);
    });
    fuente.al('salto', (ms) => {
      if (fuente === this.#activa) this.emitir('salto', ms);
    });
    fuente.al('acaba', () => {
      if (fuente === this.#activa) this.emitir('acaba', undefined);
    });
    fuente.al('mensaje', (mensaje) => this.emitir('mensaje', mensaje));
  }

  elegir(id: IdFuente): void {
    const nueva = this.#fuentes.get(id);
    if (!nueva || nueva === this.#activa) return;
    const anterior = this.#activa;
    this.#activa = nueva;
    // Even if it says it is paused: Apple's page may be about to start.
    anterior?.pausar();
    nueva.ponerVolumen(this.#volumenEfectivo());
    registro.info(`active source: ${id}`);
    this.emitir('fuente', id);
    this.emitir('cola', nueva.cola);
    this.#publicar();
  }

  ejecutar(orden: Orden): void {
    const fuente = this.#activa;
    if (!fuente) return;
    switch (orden.tipo) {
      case 'reproducir':
        return fuente.reproducir();
      case 'pausar':
        return fuente.pausar();
      case 'alternar':
        return fuente.sonando ? fuente.pausar() : fuente.reproducir();
      case 'detener':
        return fuente.detener();
      case 'siguiente':
        return fuente.siguiente();
      case 'anterior':
        return fuente.anterior();
      case 'posicionar':
        return fuente.posicionar(orden.ms);
      case 'desplazar':
        return this.#desplazar(fuente, orden.ms);
      case 'volumen':
        return this.#ponerVolumen(orden.valor);
      case 'volumen-relativo':
        return this.#ponerVolumen(this.#volumen + orden.delta);
      case 'silenciar':
        return this.#silenciar(orden.activo ?? !this.#silenciado);
      case 'aleatorio':
        return this.#ponerModos({ aleatorio: orden.activo ?? !this.#modos.aleatorio });
      case 'repetir':
        return this.#ponerModos({ repetir: orden.modo ?? siguienteModo(this.#modos.repetir) });
      case 'favorita':
        if (fuente.estado.favorita === null) return;
        return fuente.ponerFavorita(orden.activo ?? !fuente.estado.favorita);
      case 'ir-a':
        return fuente.irA(orden.idCola);
      case 'quitar-de-cola':
        return fuente.quitarDeCola(orden.idCola);
      case 'vaciar-cola':
        return fuente.vaciarCola();
      case 'mover-en-cola':
        return fuente.moverEnCola(orden.idCola, orden.destino);
      default:
        orden satisfies never;
    }
  }

  /** Lowers the real volume without moving the control (0 to 1). */
  atenuar(factor: number): void {
    this.#atenuacion = factor;
    this.#activa?.ponerVolumen(this.#volumenEfectivo());
  }

  async buscar(id: IdFuente, texto: string): Promise<Resultado[]> {
    return (await this.#fuentes.get(id)?.buscar(texto)) ?? [];
  }

  /** The lyrics given by that song's source, if any. */
  async letra(pista: Pista): Promise<LetraFuente | null> {
    return (await this.#fuentes.get(pista.fuente)?.letra(pista)) ?? null;
  }

  abrir(resultado: Resultado, modo: ModoAbrir): void {
    const fuente = this.#fuentes.get(resultado.fuente);
    if (!fuente) return;
    if (modo === 'reproducir') this.elegir(resultado.fuente);
    fuente.abrir(resultado, modo);
  }

  releer(): void {
    this.#activa?.releer();
  }

  cerrar(): void {
    for (const fuente of this.#fuentes.values()) fuente.cerrar();
  }

  #desplazar(fuente: Fuente, ms: number): void {
    const destino = Math.max(0, fuente.posicionMs + ms);
    const duracion = fuente.estado.pista?.duracionMs ?? 0;
    if (duracion > 0 && destino >= duracion) fuente.siguiente();
    else fuente.posicionar(destino);
  }

  #volumenEfectivo(): number {
    return this.#silenciado ? 0 : this.#volumen * this.#atenuacion;
  }

  #ponerVolumen(valor: number): void {
    this.#volumen = Math.round(Math.min(1, Math.max(0, valor)) * 1000) / 1000;
    this.#silenciado = false;
    this.alCambiar({ volumen: this.#volumen });
    this.#activa?.ponerVolumen(this.#volumenEfectivo());
    this.#publicar();
  }

  #ponerModos(cambio: Partial<Modos>): void {
    this.#modos = { ...this.#modos, ...cambio };
    this.alCambiar(cambio);
    this.#repartir();
  }

  #repartir(menos?: Fuente): void {
    this.#repartiendo = true;
    for (const fuente of this.#fuentes.values()) if (fuente !== menos) this.#aplicarModos(fuente);
    this.#repartiendo = false;
  }

  #aplicarModos(fuente: Fuente): void {
    const { aleatorio, repetir } = this.#modos;
    if (fuente.estado.aleatorio !== aleatorio) fuente.ponerAleatorio(aleatorio);
    if (fuente.estado.repetir !== repetir) fuente.ponerRepetir(repetir);
  }

  /** A source changed them on its own: for example, with "Shuffle" on a playlist of the page. */
  #recogerModos(origen: Fuente, { aleatorio, repetir }: Modos): void {
    if (aleatorio === this.#modos.aleatorio && repetir === this.#modos.repetir) return;
    // While a change is being handed out, those that do not have it yet have no say.
    if (this.#repartiendo) return;
    this.#modos = { aleatorio, repetir };
    this.alCambiar(this.#modos);
    this.#repartir(origen);
  }

  #silenciar(activo: boolean): void {
    this.#silenciado = activo;
    this.#activa?.ponerVolumen(this.#volumenEfectivo());
    this.#publicar();
  }

  /** The source changed the volume on its own (for example, from Apple's page). */
  #recogerVolumen(volumen: number): void {
    if (Math.abs(volumen - this.#volumenEfectivo()) < 0.005) return;
    this.#volumen = volumen;
    this.#silenciado = false;
    this.alCambiar({ volumen });
  }

  #publicar(): void {
    const estado = this.estado;
    const clave = estado.pista ? `${estado.fuente}:${estado.pista.id}` : '';
    this.emitir('estado', estado);
    if (clave !== this.#claveAnterior) {
      this.#claveAnterior = clave;
      this.emitir('pista', estado.pista);
    }
  }
}

function siguienteModo(modo: EstadoReproduccion['repetir']): EstadoReproduccion['repetir'] {
  return modo === 'no' ? 'todas' : modo === 'todas' ? 'una' : 'no';
}
