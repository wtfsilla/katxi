import type { ModoAbrir, Resultado } from '@shared/search';
import type { LetraFuente } from '@shared/lyrics';
import type { IdFuente, ModoRepetir, Pista } from '@shared/types';
import { COLA_VACIA, SIN_CAPACIDADES } from '@shared/types';
import { Fuente } from '@main/sources/source';
import type { OrdenApple, PistaApple } from './messages';
import type { MensajeRecibido, VistaApple } from './view';

type MensajeEstado = Extract<MensajeRecibido, { tipo: 'estado' }>;

/** Between songs MusicKit briefly goes through "stopped": it does not count. */
const MARGEN_PARADA_MS = 600;
/** This close to the end, a jump back to the start means it finished, not that someone moved it. */
const MARGEN_FINAL_MS = 1500;
/** After moving the volume, echoes arrive with values that are already old. */
const MARGEN_ECO_MS = 1200;
const ESPERA_RESPUESTA_MS = 8000;
/** After an error, MusicKit can stay "loading" forever. */
const MARGEN_ERROR_MS = 4000;
/** A huge playlist takes a few seconds. Beyond this, the network is not answering. */
const PREPARACION_MAXIMA_MS = 45_000;
/** Pause after which the account's playback slot is released. */
const PAUSA_LARGA_MS = 5 * 60_000;

/** Translates Apple's website into the common interface. */
export class FuenteApple extends Fuente {
  readonly id: IdFuente = 'apple';
  #parada: NodeJS.Timeout | null = null;
  #vacio: MensajeEstado | null = null;
  /** Play or pause commands the page has not fulfilled yet, and what the last one asked for. */
  #sinCumplir = 0;
  #quiereSonar = false;
  #pausaLarga: NodeJS.Timeout | null = null;
  #trasError: NodeJS.Timeout | null = null;
  #preparacion: NodeJS.Timeout | null = null;
  #volumenPedido: number | null = null;
  #momentoVolumen = 0;
  /** The ones the page should have. On reload it goes back to its own, and they must be repeated. */
  #modos: { aleatorio: boolean; repetir: ModoRepetir } = { aleatorio: false, repetir: 'no' };
  #momentoModos = 0;
  #dudaModos: NodeJS.Timeout | null = null;
  /** After "stop" the page stays paused at the start; to the outside it is "stopped". */
  #detenida = false;
  #contador = 0;
  /** What has been asked of the page and not answered yet. */
  readonly #pendientes = new Map<number, (respuesta: unknown) => void>();

  constructor(private readonly vista: VistaApple) {
    super();
    vista.al('mensaje', (mensaje) => this.#recibir(mensaje));
    vista.al('reinicio', () => this.#vaciar());
  }

  reproducir(): void {
    this.#detenida = false;
    this.#pedir(true);
  }

  pausar(): void {
    this.#pedir(false);
  }

  #pedir(suene: boolean): void {
    this.#sinCumplir += 1;
    this.#quiereSonar = suene;
    this.vista.mandar({ tipo: suene ? 'reproducir' : 'pausar' });
  }

  /** The page lags a little behind: until it complies, the last thing asked for is what counts. */
  override get sonando(): boolean {
    return this.#sinCumplir > 0 ? this.#quiereSonar : super.sonando;
  }

  override get callando(): boolean {
    return this.#sinCumplir > 0 && !this.#quiereSonar;
  }

  detener(): void {
    this.#detenida = true;
    this.vista.mandar({ tipo: 'detener' });
  }

  siguiente(): void {
    this.vista.mandar({ tipo: 'siguiente' });
  }

  anterior(): void {
    this.vista.mandar({ tipo: 'anterior' });
  }

  posicionar(ms: number): void {
    this.vista.mandar({ tipo: 'posicionar', segundos: ms / 1000 });
    // The result is anticipated so that the bar does not wait for the page.
    this.actualizar({ posicionMs: ms, marca: Date.now() });
    this.emitir('salto', ms);
  }

  ponerVolumen(valor: number): void {
    this.#volumenPedido = valor;
    this.#momentoVolumen = Date.now();
    this.vista.mandar({ tipo: 'volumen', valor });
    this.actualizar({ volumen: valor });
  }

  ponerAleatorio(activo: boolean): void {
    this.#modos.aleatorio = activo;
    this.#momentoModos = Date.now();
    this.vista.mandar({ tipo: 'aleatorio', activo });
    this.actualizar({ aleatorio: activo });
  }

  ponerRepetir(modo: ModoRepetir): void {
    this.#modos.repetir = modo;
    this.#momentoModos = Date.now();
    this.vista.mandar({ tipo: 'repetir', modo });
    this.actualizar({ repetir: modo });
  }

  ponerFavorita(activa: boolean): void {
    const id = this.estado.pista?.id;
    if (!id) return;
    this.vista.mandar({ tipo: 'favorita', id, activa });
    // The result is anticipated. If Apple does not accept it, another message comes to undo it.
    this.actualizar({ favorita: activa });
  }

  irA(idCola: string): void {
    this.#detenida = false;
    this.vista.mandar({ tipo: 'ir-a', idCola });
  }

  quitarDeCola(idCola: string): void {
    this.vista.mandar({ tipo: 'quitar', idCola });
  }

  vaciarCola(): void {
    this.vista.mandar({ tipo: 'vaciar' });
  }

  moverEnCola(idCola: string, destino: number): void {
    this.vista.mandar({ tipo: 'mover', idCola, destino });
  }

  async buscar(texto: string): Promise<Resultado[]> {
    const resultados = await this.#preguntar<Resultado[]>((peticion) => ({
      tipo: 'buscar',
      peticion,
      texto,
    }));
    return resultados ?? [];
  }

  /** The account's playlists. Null if the page does not answer or cannot read them. */
  async listas(): Promise<Resultado[] | null> {
    const respuesta = await this.#preguntar<Resultado[] | false>((peticion) => ({
      tipo: 'listas',
      peticion,
    }));
    return respuesta || null;
  }

  /** Adds a song to one of the account's playlists, or creates one with it. */
  async anadirALista(id: string, destino: { lista: string } | { nombre: string }): Promise<boolean> {
    const bien = await this.#preguntar<boolean>((peticion) => ({ tipo: 'a-lista', peticion, id, destino }));
    return bien === true;
  }

  /** When the queue ends, whether to go on with similar music. */
  ponerAutoplay(activo: boolean): void {
    this.vista.mandar({ tipo: 'autoplay', activo });
  }

  override async letra({ id }: Pista): Promise<LetraFuente | null> {
    // Songs people have uploaded themselves are not in the catalog, and have no lyrics.
    if (!/^\d+$/.test(id)) return null;
    return this.#preguntar<LetraFuente>((peticion) => ({ tipo: 'letra', peticion, id }));
  }

  /** Asks the page something and waits for its answer. Null if there is none. */
  async #preguntar<T>(orden: (peticion: number) => OrdenApple): Promise<T | null> {
    if (this.vista.estado.gancho !== 'conectado') return null;
    const peticion = ++this.#contador;
    return new Promise((listo) => {
      const terminar = (respuesta: unknown): void => {
        clearTimeout(reloj);
        this.#pendientes.delete(peticion);
        listo(respuesta as T | null);
      };
      const reloj = setTimeout(() => terminar(null), ESPERA_RESPUESTA_MS);
      this.#pendientes.set(peticion, terminar);
      this.vista.mandar(orden(peticion));
    });
  }

  abrir({ tipo, id }: Resultado, modo: ModoAbrir): void {
    this.#detenida = false;
    this.vista.mandar({ tipo: 'abrir', clase: tipo, id, modo });
  }

  override releer(): void {
    this.vista.mandar({ tipo: 'releer' });
  }

  cerrar(): void {
    this.#cancelarParada();
    if (this.#pausaLarga) clearTimeout(this.#pausaLarga);
    if (this.#trasError) clearTimeout(this.#trasError);
    if (this.#preparacion) clearTimeout(this.#preparacion);
    if (this.#dudaModos) clearTimeout(this.#dudaModos);
  }

  #recibir(mensaje: MensajeRecibido): void {
    if (mensaje.tipo === 'estado') this.#recibirEstado(mensaje);
    else if (mensaje.tipo === 'posicion') {
      this.actualizar({ posicionMs: mensaje.ms, marca: Date.now() });
      this.emitir('salto', mensaje.ms);
    } else if (mensaje.tipo === 'cumplida') {
      this.#sinCumplir = Math.max(0, this.#sinCumplir - 1);
    } else if (mensaje.tipo === 'preparando') {
      this.#preparar(mensaje.activo);
    } else if (mensaje.tipo === 'cola') {
      this.actualizarCola({
        elementos: mensaje.elementos.map((e) => ({ idCola: e.idCola, pista: aPista(e.pista) })),
        indice: mensaje.indice,
        total: mensaje.total,
      });
      this.#actualizarCapacidades();
    } else if (mensaje.tipo === 'resultados') {
      const resultados = mensaje.resultados.map(({ caratula, ...resto }): Resultado => ({
        ...resto,
        fuente: 'apple',
        ...(caratula?.startsWith('https://') ? { caratula } : {}),
      }));
      this.#pendientes.get(mensaje.peticion)?.(resultados);
    } else if (mensaje.tipo === 'hecho') {
      this.#pendientes.get(mensaje.peticion)?.(mensaje.bien);
    } else if (mensaje.tipo === 'letra') {
      const { lineas, sincronizada } = mensaje;
      this.#pendientes.get(mensaje.peticion)?.(lineas.length > 0 ? { lineas, sincronizada } : null);
    } else if (mensaje.tipo === 'favorita') {
      if (mensaje.id === this.estado.pista?.id) this.actualizar({ favorita: mensaje.activa });
      if (mensaje.fallo) this.emitir('mensaje', { tipo: 'error', clave: 'error.favorita' });
    } else if (mensaje.tipo === 'comprobado') {
      this.#sinCumplir = 0;
      // The page starts with its own settings: katxi's prevail.
      if (this.#volumenPedido !== null) this.ponerVolumen(this.#volumenPedido);
      this.ponerAleatorio(this.#modos.aleatorio);
      this.ponerRepetir(this.#modos.repetir);
    } else if (mensaje.tipo === 'error') {
      this.emitir('mensaje', {
        tipo: 'error',
        clave: claveDeError(mensaje.codigo),
        datos: { codigo: mensaje.codigo },
      });
      this.#revisarTrasError();
    }
  }

  #recibirEstado(mensaje: MensajeEstado): void {
    const vacio = mensaje.pista === null || mensaje.estado === 'detenido';
    if (vacio && this.estado.pista !== null) {
      // Several come in a row and only the last one says how things stand.
      this.#vacio = mensaje;
      this.#parada ??= setTimeout(() => {
        this.#parada = null;
        if (this.#vacio) this.#descansar(this.#vacio);
      }, MARGEN_PARADA_MS);
      return;
    }
    this.#cancelarParada();
    this.#publicar(mensaje);
  }

  /**
   * The queue ended or the song failed: MusicKit has none, but its queue still points to the one it would
   * play next. That one is kept in view, instead of an empty bar.
   */
  #descansar(mensaje: MensajeEstado): void {
    const senalada = mensaje.pista ? null : (this.cola.elementos[this.cola.indice]?.pista ?? null);
    if (!senalada) this.#publicar(mensaje);
    else {
      const { pista } = this.estado;
      const estado = mensaje.estado === 'cargando' ? 'cargando' : 'pausado';
      this.#publicar({ ...mensaje, estado, posicionMs: 0 }, pista?.id === senalada.id ? pista : senalada);
    }
  }

  #publicar(mensaje: MensajeEstado, pista = mensaje.pista ? aPista(mensaje.pista) : null): void {
    if (mensaje.estado === 'reproduciendo') this.#detenida = false;
    const previa = this.posicionMs;
    const duracion = this.estado.pista?.duracionMs ?? 0;
    const alFinal = duracion > 0 && previa >= duracion - MARGEN_FINAL_MS;
    const misma = this.estado.pista?.id === pista?.id;
    this.actualizar({
      estado: this.#detenida && mensaje.estado === 'pausado' ? 'detenido' : mensaje.estado,
      pista,
      // Nothing is known about another song yet: the page says so a moment later.
      favorita: misma ? this.estado.favorita : null,
      posicionMs: mensaje.posicionMs,
      marca: Date.now(),
      volumen: this.#volumenFiable(mensaje.volumen),
      ...this.#modosFiables(mensaje),
      capacidades: this.#capacidades(pista !== null, mensaje.posicionable),
    });
    this.#vigilarPausa(mensaje.estado === 'pausado');
    if (!misma || Math.abs(previa - mensaje.posicionMs) <= 1500) return;
    this.emitir('salto', mensaje.posicionMs);
    if (alFinal && mensaje.posicionMs < MARGEN_FINAL_MS) this.emitir('acaba', undefined);
  }

  #preparar(activo: boolean): void {
    if (this.#preparacion) clearTimeout(this.#preparacion);
    this.#preparacion = activo ? setTimeout(() => this.#preparar(false), PREPARACION_MAXIMA_MS) : null;
    this.actualizar({ preparando: activo });
  }

  /**
   * If it neither recovers nor moves on to another song, it is taken as stopped: "loading" prevents the
   * computer from sleeping.
   */
  #revisarTrasError(): void {
    if (this.#trasError) clearTimeout(this.#trasError);
    this.#trasError = setTimeout(() => {
      this.#trasError = null;
      if (this.estado.estado === 'cargando') this.actualizar({ estado: 'pausado', marca: Date.now() });
    }, MARGEN_ERROR_MS);
  }

  #vigilarPausa(enPausa: boolean): void {
    if (!enPausa) {
      if (this.#pausaLarga) clearTimeout(this.#pausaLarga);
      this.#pausaLarga = null;
      return;
    }
    this.#pausaLarga ??= setTimeout(() => {
      this.#pausaLarga = null;
      if (this.vista.soltarEnPausa) this.vista.mandar({ tipo: 'soltar' });
    }, PAUSA_LARGA_MS);
  }

  #volumenFiable(recibido: number): number {
    const reciente = Date.now() - this.#momentoVolumen < MARGEN_ECO_MS;
    return reciente && this.#volumenPedido !== null ? this.#volumenPedido : recibido;
  }

  /**
   * Right after asking, messages already on their way still carry the old ones. After a moment, whatever the
   * page last said prevails: someone may have changed them there too.
   */
  #modosFiables({ aleatorio, repetir }: MensajeEstado) {
    if (this.#dudaModos) clearTimeout(this.#dudaModos);
    this.#dudaModos = null;
    const queda = this.#momentoModos + MARGEN_ECO_MS - Date.now();
    if (queda <= 0) this.#modos = { aleatorio, repetir };
    else if (aleatorio !== this.#modos.aleatorio || repetir !== this.#modos.repetir) {
      this.#dudaModos = setTimeout(() => {
        this.#dudaModos = null;
        this.#modos = { aleatorio, repetir };
        this.actualizar({ aleatorio, repetir });
      }, queda);
    }
    return { ...this.#modos };
  }

  #actualizarCapacidades(): void {
    const { pista, capacidades } = this.estado;
    this.actualizar({ capacidades: this.#capacidades(pista !== null, capacidades.posicionar) });
  }

  #capacidades(hayPista: boolean, posicionable: boolean) {
    const { elementos } = this.cola;
    const hay = hayPista || elementos.length > 0;
    return {
      reproducir: hay,
      pausar: hay,
      // At the end of the queue Apple may add more songs: it is not blocked.
      siguiente: hay,
      anterior: hay,
      posicionar: hayPista && posicionable,
      aleatorio: true,
      repetir: true,
      editarCola: this.vista.estado.comprobaciones.some((c) => c.id === 'editar-cola' && c.correcta),
    };
  }

  #vaciar(): void {
    this.#cancelarParada();
    if (this.#preparacion) clearTimeout(this.#preparacion);
    if (this.#dudaModos) clearTimeout(this.#dudaModos);
    this.#preparacion = null;
    this.#dudaModos = null;
    this.#vigilarPausa(false);
    this.#detenida = false;
    this.#sinCumplir = 0;
    this.actualizarCola(COLA_VACIA);
    this.actualizar({
      estado: 'detenido',
      pista: null,
      favorita: null,
      preparando: false,
      posicionMs: 0,
      marca: Date.now(),
      capacidades: { ...SIN_CAPACIDADES },
    });
  }

  #cancelarParada(): void {
    if (this.#parada) clearTimeout(this.#parada);
    this.#parada = null;
  }
}

function aPista(pista: PistaApple): Pista {
  const { caratula, ...resto } = pista;
  // Only covers over HTTPS; those of the uploaded library may come as `blob:`.
  return JSON.parse(
    JSON.stringify({
      ...resto,
      fuente: 'apple',
      caratula: caratula?.startsWith('https://') ? caratula : undefined,
    }),
  ) as Pista;
}

/** Turns MusicKit's codes into a message people can understand. */
export function claveDeError(codigo: string): string {
  if (/DRM|MEDIA_KEY|KEY_SYSTEM|WIDEVINE/i.test(codigo)) return 'error.drm';
  if (/SUBSCRIPTION|ACCESS_DENIED/i.test(codigo)) return 'error.suscripcion';
  if (/AUTHORIZATION|TOKEN|UNAUTHORIZED/i.test(codigo)) return 'error.sesion';
  if (/CONTENT_(RESTRICTED|UNAVAILABLE)|NOT_FOUND|CONTENT_UNSUPPORTED/i.test(codigo))
    return 'error.noDisponible';
  if (/DEVICE_LIMIT|STREAM_UPSELL/i.test(codigo)) return 'error.otroDispositivo';
  if (/NETWORK|REQUEST|TIMEOUT/i.test(codigo)) return 'error.red';
  return 'error.reproduccion';
}
