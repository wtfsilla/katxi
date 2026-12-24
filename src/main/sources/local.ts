import type { ModoAbrir, Resultado } from '@shared/search';
import type { Config } from '@shared/config';
import type { Capacidades, ElementoCola, IdFuente, ModoRepetir, Pista } from '@shared/types';
import type { EventoMpv } from '../local/mpv';
import { Mpv } from '../local/mpv';
import { crearRegistro } from '../log';
import type { EstadoFuente } from './source';
import { Fuente } from './source';
import { ListaReproduccion } from './play-queue';

const registro = crearRegistro('local');

/** While paused, mpv closes after ten minutes: it is reopened at the same point. */
const REPOSO_MS = 10 * 60_000;
/** After this many files failing in a row, it stops trying. */
const FALLOS_MAXIMOS = 5;

/** What the source needs from the library. */
export interface AlmacenLocal {
  ruta(id: string): string | null;
  pistas(ids: readonly string[]): Pista[];
  buscar(texto: string): Resultado[];
  /** Songs of a search result, and which one to start with. */
  deResultado(resultado: Resultado): Pista[];
  /** Null: a song opened on its own, which is not in the library. */
  esFavorita(id: string): boolean | null;
  ponerFavorita(id: string, activo: boolean): void;
}

export interface OpcionesLocal {
  almacen: AlmacenLocal;
  config: () => Config['audio'];
  /** Path to mpv, or null if it is not installed. */
  mpv: () => string | null;
  argumentos?: readonly string[];
  /** So that the screens read the playlists again. */
  alCambiarFavorita?: () => void;
}

export interface SesionLocal {
  ids: string[];
  indice: number;
  posicionMs: number;
  repetir?: ModoRepetir;
  /** If the queue is shuffled, the place of each song in the normal order. */
  puestos?: number[] | null;
}

/** mpv uses a cubic curve; Apple and the rest, a linear one. This way the same control sounds the same. */
export const volumenMpv = (lineal: number): number => Math.cbrt(Math.min(1, Math.max(0, lineal))) * 100;

/** Your own files, played with mpv at their original rate and depth. */
export class FuenteLocal extends Fuente {
  readonly id: IdFuente = 'local';
  readonly #lista = new ListaReproduccion();
  #mpv: Mpv | null = null;
  #volumen = 1;
  #salida: string | null = null;
  #reposo: NodeJS.Timeout | null = null;
  #fallos = 0;
  /** How many times something that changes the position or the pause has been requested. */
  #ordenes = 0;
  /** mpv has already opened the file. Before that it ignores seeks, so the last one is kept. */
  #abierto = false;
  #saltoPendiente: number | null = null;
  /** Entries in mpv's list: the one playing and the one coming. */
  #entradaActual = -1;
  #entradaProxima = -1;
  #cargada: ElementoCola | null = null;
  #proxima: ElementoCola | null = null;
  /** Commands to mpv go in line so that the list of two does not get out of step. */
  #turno: Promise<unknown> = Promise.resolve();

  constructor(private readonly opciones: OpcionesLocal) {
    super();
    this.actualizar({ capacidades: this.#capacidades() });
  }

  // ---------------------------------------------------------------- Commands

  reproducir(): void {
    if (!this.#lista.actual || this.estado.estado === 'reproduciendo') return;
    this.#cancelarReposo();
    this.#ordenes += 1;
    if (this.#mpv?.vivo && this.#cargada === this.#lista.actual) {
      this.actualizar({ estado: 'reproduciendo', posicionMs: this.posicionMs, marca: Date.now() });
      this.#enFila((mpv) => mpv.poner('pause', false));
    } else {
      this.#cargar(this.posicionMs, true);
    }
  }

  pausar(): void {
    if (!['reproduciendo', 'cargando'].includes(this.estado.estado)) return;
    this.#ordenes += 1;
    this.actualizar({ estado: 'pausado', posicionMs: this.posicionMs, marca: Date.now() });
    this.#enFila((mpv) => mpv.poner('pause', true));
    this.#medir();
    this.#programarReposo();
  }

  detener(): void {
    this.#soltarMotor();
    this.actualizar({ estado: 'detenido', posicionMs: 0, marca: Date.now() });
    this.emitir('salto', 0);
  }

  siguiente(): void {
    if (this.#lista.avanzar(false)) this.#empezar();
    else this.detener();
  }

  anterior(): void {
    if (this.posicionMs > 3000) this.posicionar(0);
    else if (this.#lista.retroceder()) this.#empezar();
  }

  posicionar(ms: number): void {
    const duracion = this.estado.pista?.duracionMs ?? 0;
    const posicionMs = Math.min(Math.max(0, ms), Math.max(0, duracion - 200));
    this.#ordenes += 1;
    this.actualizar({ posicionMs, marca: Date.now() });
    this.emitir('salto', posicionMs);
    if (this.#cargada !== this.#lista.actual) return;
    if (this.#abierto) this.#saltar(posicionMs);
    else this.#saltoPendiente = posicionMs;
  }

  ponerVolumen(volumen: number): void {
    this.#volumen = volumen;
    this.#enFila((mpv) => mpv.poner('volume', volumenMpv(volumen)));
    this.actualizar({ volumen });
  }

  ponerAleatorio(activo: boolean): void {
    this.#lista.ponerAleatorio(activo);
    this.#publicarCola();
    this.actualizar({ aleatorio: activo });
  }

  ponerRepetir(modo: ModoRepetir): void {
    this.#lista.repetir = modo;
    this.#precargar();
    this.actualizar({ repetir: modo, capacidades: this.#capacidades() });
  }

  ponerFavorita(activo: boolean): void {
    if (this.estado.pista) this.opciones.almacen.ponerFavorita(this.estado.pista.id, activo);
    this.revisarFavorita();
    this.opciones.alCambiarFavorita?.();
  }

  /** The favorites playlist may have changed from somewhere else. */
  revisarFavorita(): void {
    const favorita = this.#esFavorita(this.estado.pista);
    if (favorita !== this.estado.favorita) this.actualizar({ favorita });
  }

  irA(idCola: string): void {
    if (this.#lista.irA(idCola)) this.#empezar(true);
  }

  quitarDeCola(idCola: string): void {
    if (this.#lista.quitar(idCola)) this.#empezar();
    else this.#publicarCola();
  }

  vaciarCola(): void {
    this.#lista.recortar();
    this.#publicarCola();
  }

  moverEnCola(idCola: string, destino: number): void {
    this.#lista.mover(idCola, destino);
    this.#publicarCola();
  }

  async buscar(texto: string): Promise<Resultado[]> {
    return this.opciones.almacen.buscar(texto);
  }

  abrir(resultado: Resultado, modo: ModoAbrir): void {
    const pistas = this.opciones.almacen.deResultado(resultado);
    const inicio = resultado.tipo === 'cancion' ? pistas.findIndex((p) => p.id === resultado.id) : 0;
    this.poner(modo === 'reproducir' ? pistas : pistas.slice(inicio, inicio + 1), Math.max(0, inicio), modo);
  }

  /** Replaces the queue and plays, or adds to the existing one. */
  poner(pistas: readonly Pista[], inicio: number, modo: ModoAbrir, aleatorio?: boolean): void {
    if (pistas.length === 0) return;
    if (modo !== 'reproducir') {
      const vacia = this.#lista.longitud === 0;
      this.#lista.anadir(pistas, modo);
      if (vacia) this.#empezar();
      else this.#publicarCola();
      return;
    }
    if (aleatorio !== undefined) this.#lista.ponerAleatorio(aleatorio);
    this.#lista.poner(pistas, inicio);
    this.#empezar(true);
    this.actualizar({ aleatorio: this.#lista.aleatorio });
  }

  // ---------------------------------------------------------------- Between sessions

  sesion(): SesionLocal {
    const { elementos, indice } = this.#lista.cola();
    return {
      ids: elementos.map((e) => e.pista.id),
      indice,
      posicionMs: Math.round(this.posicionMs),
      repetir: this.#lista.repetir,
      puestos: this.#lista.puestos(),
    };
  }

  /** Leaves the queue from last time, paused and where it was. */
  restaurar({ ids, indice, posicionMs, repetir = 'no', puestos = null }: SesionLocal): void {
    // Some may be missing: deleted, or opened without being in the library.
    const quedan = ids.flatMap((id, i) => {
      const [pista] = this.opciones.almacen.pistas([id]);
      return pista ? [{ pista, i }] : [];
    });
    this.#lista.repetir = repetir;
    const nuevo = quedan.findIndex(({ i }) => i === indice);
    this.#lista.restaurar(
      quedan.map(({ pista }) => pista),
      Math.max(0, nuevo),
      puestos && quedan.map(({ i }) => puestos[i] ?? i),
    );
    this.#publicarCola();
    this.actualizar({
      estado: quedan.length > 0 ? 'pausado' : 'detenido',
      pista: this.#lista.actual?.pista ?? null,
      posicionMs: nuevo >= 0 ? posicionMs : 0,
      marca: Date.now(),
      aleatorio: this.#lista.aleatorio,
      repetir,
      capacidades: this.#capacidades(),
    });
  }

  /** Where mpv plays. Null: the system's output. */
  ponerSalida(nombre: string | null): void {
    if (nombre === this.#salida) return;
    this.#salida = nombre;
    this.#enFila((mpv) => this.#aplicarSalida(mpv));
  }

  /** The sound settings changed. */
  aplicarAudio(): void {
    this.#enFila((mpv) => this.#ponerReplayGain(mpv));
  }

  override releer(): void {
    if (this.estado.estado === 'reproduciendo') this.#medir();
  }

  cerrar(): void {
    this.#soltarMotor();
  }

  protected override actualizar(cambio: Partial<EstadoFuente>): void {
    const { pista } = cambio;
    super.actualizar(pista === undefined ? cambio : { ...cambio, favorita: this.#esFavorita(pista) });
  }

  #esFavorita(pista: Pista | null): boolean | null {
    return pista && this.opciones.almacen.esFavorita(pista.id);
  }

  // ---------------------------------------------------------------- Engine

  /** Starts the list's current song, playing if it already was. */
  #empezar(forzarSonido = false): void {
    const suena = forzarSonido || ['reproduciendo', 'cargando'].includes(this.estado.estado);
    const pista = this.#lista.actual?.pista ?? null;
    this.#cancelarReposo();
    this.#publicarCola(false);
    this.actualizar({
      pista,
      estado: pista ? (suena ? 'cargando' : 'pausado') : 'detenido',
      posicionMs: 0,
      marca: Date.now(),
      capacidades: this.#capacidades(),
    });
    if (!pista) this.#soltarMotor();
    // Whoever hears the change may have paused (the timer does): the current state is checked.
    else if (this.estado.estado === 'cargando') this.#cargar(0, true);
    else {
      this.#cargada = null;
      if (this.#mpv) this.#programarReposo();
    }
  }

  #cargar(posicionMs: number, sonar: boolean): void {
    const elemento = this.#lista.actual;
    if (!elemento) return;
    const ruta = this.opciones.almacen.ruta(elemento.pista.id);
    this.#cargada = elemento;
    this.#abierto = false;
    this.#saltoPendiente = null;
    this.actualizar({ estado: 'cargando', posicionMs, marca: Date.now() });
    if (!this.#encender()) return;
    this.#enFila(async (mpv) => {
      if (this.#cargada !== elemento) return;
      if (!ruta) {
        this.#fallar(elemento);
        return;
      }
      await this.#ponerReplayGain(mpv);
      await mpv.poner('start', posicionMs > 500 ? String(posicionMs / 1000) : 'none');
      this.#entradaProxima = -1;
      this.#proxima = null;
      await mpv.poner('pause', !sonar);
      this.#entradaActual = entradaDe(await mpv.ordenar('loadfile', ruta, 'replace'));
    });
  }

  #saltar(posicionMs: number): void {
    this.#enFila((mpv) => mpv.ordenar('seek', posicionMs / 1000, 'absolute+exact'));
  }

  /** Gets the next one ready so that mpv joins it without a gap. */
  #precargar(): void {
    this.#enFila(async (mpv) => {
      const siguiente = this.#lista.proximo();
      if (!this.#cargada || this.#proxima === siguiente) return;
      if (this.#proxima) {
        this.#proxima = null;
        this.#entradaProxima = -1;
        await mpv.ordenar('playlist-remove', 1).catch(() => {});
      }
      const ruta = siguiente && this.opciones.almacen.ruta(siguiente.pista.id);
      if (!ruta) return;
      this.#proxima = siguiente;
      this.#entradaProxima = entradaDe(await mpv.ordenar('loadfile', ruta, 'append'));
    });
  }

  #encender(): boolean {
    if (this.#mpv?.vivo) return true;
    const programa = this.opciones.mpv();
    if (!programa) {
      this.actualizar({ estado: 'pausado', marca: Date.now() });
      this.#cargada = null;
      this.emitir('mensaje', { tipo: 'error', clave: 'local.sinMpv' });
      return false;
    }
    const mpv = new Mpv(programa, this.opciones.argumentos);
    this.#mpv = mpv;
    mpv.al('evento', (evento) => {
      if (this.#mpv === mpv) this.#recibir(evento);
    });
    mpv.al('salida', () => {
      if (this.#mpv !== mpv) return;
      this.#mpv = null;
      this.#cargada = null;
      registro.aviso('mpv closed by itself');
      this.actualizar({ estado: 'pausado', posicionMs: this.posicionMs, marca: Date.now() });
    });
    this.#enFila((m) => m.poner('volume', volumenMpv(this.#volumen)));
    if (this.#salida) this.#enFila((m) => this.#aplicarSalida(m));
    return true;
  }

  #recibir(evento: EventoMpv): void {
    if (evento.event === 'start-file' && evento.playlist_entry_id === this.#entradaProxima) {
      this.#abierto = false;
      this.#saltoPendiente = null;
      this.#enlazar();
    } else if (evento.event === 'file-loaded') {
      this.#abierto = true;
      if (this.#saltoPendiente !== null) this.#saltar(this.#saltoPendiente);
      this.#saltoPendiente = null;
    } else if (evento.event === 'playback-restart') {
      this.#fallos = 0;
      // The starting point was only for this song, not for the next one.
      this.#enFila((mpv) => mpv.poner('start', 'none'));
      this.#medir();
      this.#precargar();
    } else if (evento.event === 'end-file') {
      this.#terminoFichero(evento);
    }
  }

  /** mpv moved on to the next one by itself: the list follows. */
  #enlazar(): void {
    this.#entradaActual = this.#entradaProxima;
    this.#cargada = this.#proxima;
    this.#entradaProxima = -1;
    this.#proxima = null;
    this.#lista.avanzar(true);
    this.#enFila((mpv) => mpv.ordenar('playlist-remove', 0).catch(() => {}));
    this.actualizar({
      pista: this.#lista.actual?.pista ?? null,
      estado: 'reproduciendo',
      posicionMs: 0,
      marca: Date.now(),
      capacidades: this.#capacidades(),
    });
    // Repeating the same one does not change song, but it does go back to the start.
    this.emitir('salto', 0);
    this.#publicarCola();
    this.emitir('acaba', undefined);
  }

  #terminoFichero({ reason, playlist_entry_id: entrada, file_error: error }: EventoMpv): void {
    if (entrada !== this.#entradaActual) return;
    if (reason === 'error') {
      registro.aviso('could not play a file', error);
      if (this.#cargada) this.#fallar(this.#cargada);
    } else if (reason === 'eof' && this.#entradaProxima === -1) {
      // Nothing ready: either the queue ended or there was no time (songs a couple of seconds long).
      if (this.#lista.avanzar(true)) this.#empezar();
      else this.detener();
      this.emitir('acaba', undefined);
    }
  }

  #fallar(elemento: ElementoCola): void {
    this.#fallos += 1;
    this.emitir('mensaje', {
      tipo: 'error',
      clave: 'local.noSuena',
      datos: { titulo: elemento.pista.titulo },
    });
    const seguir =
      this.#fallos < Math.min(FALLOS_MAXIMOS, this.#lista.longitud) && this.#lista.avanzar(false);
    if (seguir) this.#empezar();
    else this.detener();
  }

  /**
   * Asks mpv where it is. If meanwhile it is paused, resumed or moved elsewhere, the answer is already old
   * and is discarded: it would overwrite what was just requested.
   */
  #medir(): void {
    const ordenes = this.#ordenes;
    this.#enFila(async (mpv) => {
      const [segundos, enPausa, saltando] = await Promise.all([
        mpv.leer<number>('time-pos'),
        mpv.leer<boolean>('pause'),
        mpv.leer<boolean>('seeking'),
      ]);
      // Halfway through a seek it is not measured: when it finishes, another `playback-restart` comes.
      if (segundos === null || saltando || ordenes !== this.#ordenes || this.#cargada !== this.#lista.actual)
        return;
      const posicionMs = Math.max(0, segundos * 1000);
      const desvio = Math.abs(posicionMs - this.posicionMs);
      this.actualizar({
        estado: enPausa ? 'pausado' : 'reproduciendo',
        posicionMs,
        marca: Date.now(),
      });
      if (desvio > 1000) this.emitir('salto', posicionMs);
    });
  }

  #aplicarSalida(mpv: Mpv): Promise<unknown> {
    return mpv.poner('audio-device', this.#salida ? `pipewire/${this.#salida}` : 'auto');
  }

  async #ponerReplayGain(mpv: Mpv): Promise<void> {
    const { replayGain, preamplificador } = this.opciones.config();
    let modo = replayGain;
    if (modo === 'auto') {
      // Within an album its differences are respected; when mixing songs, they are not.
      const { elementos, indice } = this.#lista.cola();
      const album = elementos[indice]?.pista.album;
      const vecina = elementos[indice + 1] ?? elementos[indice - 1];
      modo = !this.#lista.aleatorio && album && vecina?.pista.album === album ? 'album' : 'pista';
    }
    await mpv.poner('replaygain', { no: 'no', pista: 'track', album: 'album' }[modo]);
    await mpv.poner('replaygain-preamp', preamplificador);
    // With the gain applied, mpv lowers just enough so that peaks do not clip.
    await mpv.poner('replaygain-clip', false);
  }

  #enFila(tarea: (mpv: Mpv) => Promise<unknown>): void {
    const mpv = this.#mpv;
    if (!mpv?.vivo) return;
    this.#turno = this.#turno
      .then(() => (this.#mpv === mpv && mpv.vivo ? tarea(mpv) : undefined))
      .catch((error: unknown) => registro.aviso('mpv', error));
  }

  #soltarMotor(): void {
    this.#cancelarReposo();
    const mpv = this.#mpv;
    this.#mpv = null;
    this.#cargada = null;
    this.#proxima = null;
    this.#entradaActual = -1;
    this.#entradaProxima = -1;
    mpv?.cerrar();
  }

  #programarReposo(): void {
    this.#cancelarReposo();
    this.#reposo = setTimeout(() => {
      this.actualizar({ posicionMs: this.posicionMs, marca: Date.now() });
      this.#soltarMotor();
    }, REPOSO_MS);
  }

  #cancelarReposo(): void {
    if (this.#reposo) clearTimeout(this.#reposo);
    this.#reposo = null;
  }

  #publicarCola(precargar = true): void {
    this.actualizarCola(this.#lista.cola());
    const capacidades = this.#capacidades();
    if (JSON.stringify(capacidades) !== JSON.stringify(this.estado.capacidades))
      this.actualizar({ capacidades });
    if (precargar) this.#precargar();
  }

  #capacidades(): Capacidades {
    const hay = this.#lista.actual !== null;
    const { indice, elementos } = this.#lista.cola();
    return {
      reproducir: hay,
      pausar: hay,
      siguiente: hay && (indice < elementos.length - 1 || this.#lista.repetir !== 'no'),
      anterior: hay,
      posicionar: hay,
      aleatorio: true,
      repetir: true,
      editarCola: true,
    };
  }
}

const entradaDe = (respuesta: unknown): number =>
  (respuesta as { playlist_entry_id?: number } | null)?.playlist_entry_id ?? -1;
