import type { Variant } from '@jellybrick/dbus-next';
import type { Orden } from '@shared/commands';
import type { EstadoReproduccion, Pista } from '@shared/types';
import { ficheroCaratula } from '../covers';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import type { Bus } from './bus';
import { ID_APP, v } from './bus';
import { InterfazDBus, anunciarCambios } from './dbus-interface';
import { pathToFileURL } from 'node:url';

const registro = crearRegistro('mpris');

const RUTA = '/org/mpris/MediaPlayer2';
const NOMBRE = 'org.mpris.MediaPlayer2.katxi';
const RUTA_PISTA = '/io/github/wtfsilla/katxi/pista';
const SIN_PISTA = '/org/mpris/MediaPlayer2/TrackList/NoTrack';
/** How long to wait for the cover before publishing without it. */
const ESPERA_CARATULA_MS = 180;

export interface AccionesMpris {
  ordenar: (orden: Orden) => void;
  mostrar: () => void;
  salir: () => void;
  abrir: (direccion: string) => void;
}

const microsegundos = (ms: number): bigint => BigInt(Math.max(0, Math.round(ms * 1000)));

/** Object paths only allow letters, digits and `_`. */
export const rutaPista = (pista: Pista | null): string =>
  pista ? `${RUTA_PISTA}/${Buffer.from(`${pista.fuente}:${pista.id}`).toString('hex')}` : SIN_PISTA;

export function estadoMpris(estado: EstadoReproduccion['estado']): 'Playing' | 'Paused' | 'Stopped' {
  // "Loading" counts as playing: otherwise the panel flickers on every song change.
  if (estado === 'reproduciendo' || estado === 'cargando') return 'Playing';
  return estado === 'pausado' ? 'Paused' : 'Stopped';
}

const BUCLES = { no: 'None', una: 'Track', todas: 'Playlist' } as const;

export function metadatosMpris(pista: Pista | null, caratula: string | null): Record<string, Variant> {
  const datos: Record<string, Variant> = { 'mpris:trackid': v('o', rutaPista(pista)) };
  if (!pista) return datos;
  datos['xesam:title'] = v('s', pista.titulo);
  if (pista.artista) datos['xesam:artist'] = v('as', [pista.artista]);
  if (pista.album) datos['xesam:album'] = v('s', pista.album);
  if (pista.artistaAlbum) datos['xesam:albumArtist'] = v('as', [pista.artistaAlbum]);
  if (pista.duracionMs > 0) datos['mpris:length'] = v('x', microsegundos(pista.duracionMs));
  if (pista.generos?.length) datos['xesam:genre'] = v('as', pista.generos);
  if (pista.compositor) datos['xesam:composer'] = v('as', [pista.compositor]);
  if (pista.numero) datos['xesam:trackNumber'] = v('i', pista.numero);
  if (pista.disco) datos['xesam:discNumber'] = v('i', pista.disco);
  if (pista.fecha) datos['xesam:contentCreated'] = v('s', pista.fecha);
  if (pista.url) datos['xesam:url'] = v('s', pista.url);
  if (caratula) datos['mpris:artUrl'] = v('s', pathToFileURL(caratula).href);
  return datos;
}

class Raiz extends InterfazDBus {
  readonly CanQuit = true;
  readonly CanRaise = true;
  readonly HasTrackList = false;
  readonly Identity = 'katxi';
  readonly DesktopEntry = ID_APP;
  readonly SupportedUriSchemes = ['https', 'itms', 'itmss', 'music', 'file'];
  readonly SupportedMimeTypes = ['audio/mpeg', 'audio/flac', 'audio/ogg', 'audio/opus', 'audio/mp4'];

  constructor(private readonly acciones: AccionesMpris) {
    super('org.mpris.MediaPlayer2');
  }

  Raise(): void {
    this.acciones.mostrar();
  }

  Quit(): void {
    // It answers before closing the bus.
    setImmediate(() => this.acciones.salir());
  }
}

Raiz.configureMembers({
  properties: {
    CanQuit: { signature: 'b', access: 'read' },
    CanRaise: { signature: 'b', access: 'read' },
    HasTrackList: { signature: 'b', access: 'read' },
    Identity: { signature: 's', access: 'read' },
    DesktopEntry: { signature: 's', access: 'read' },
    SupportedUriSchemes: { signature: 'as', access: 'read' },
    SupportedMimeTypes: { signature: 'as', access: 'read' },
  },
  methods: { Raise: {}, Quit: {} },
});

class Reproduccion extends InterfazDBus {
  readonly MinimumRate = 1;
  readonly MaximumRate = 1;
  readonly CanControl = true;
  #metadatos: Record<string, Variant> = metadatosMpris(null, null);

  constructor(
    private readonly reproductor: Reproductor,
    private readonly acciones: AccionesMpris,
  ) {
    super('org.mpris.MediaPlayer2.Player');
  }

  get #estado(): EstadoReproduccion {
    return this.reproductor.estado;
  }

  get PlaybackStatus(): string {
    return estadoMpris(this.#estado.estado);
  }
  get LoopStatus(): string {
    return BUCLES[this.#estado.repetir];
  }
  set LoopStatus(valor: string) {
    const modo = valor === 'Track' ? 'una' : valor === 'Playlist' ? 'todas' : 'no';
    this.acciones.ordenar({ tipo: 'repetir', modo });
  }
  get Rate(): number {
    return 1;
  }
  set Rate(valor: number) {
    // The specification says that setting the rate to 0 is the same as pausing.
    if (valor === 0) this.acciones.ordenar({ tipo: 'pausar' });
  }
  get Shuffle(): boolean {
    return this.#estado.aleatorio;
  }
  set Shuffle(activo: boolean) {
    this.acciones.ordenar({ tipo: 'aleatorio', activo });
  }
  get Metadata(): Record<string, Variant> {
    return this.#metadatos;
  }
  get Volume(): number {
    const { volumen, silenciado } = this.#estado;
    return silenciado ? 0 : volumen;
  }
  set Volume(valor: number) {
    if (Number.isFinite(valor)) {
      this.acciones.ordenar({ tipo: 'volumen', valor: Math.min(1, Math.max(0, valor)) });
    }
  }
  get Position(): bigint {
    return microsegundos(this.reproductor.posicionMs);
  }
  get CanGoNext(): boolean {
    return this.#estado.capacidades.siguiente;
  }
  get CanGoPrevious(): boolean {
    return this.#estado.capacidades.anterior;
  }
  get CanPlay(): boolean {
    return this.#estado.capacidades.reproducir;
  }
  get CanPause(): boolean {
    return this.#estado.capacidades.pausar;
  }
  get CanSeek(): boolean {
    return this.#estado.capacidades.posicionar;
  }

  Next(): void {
    this.acciones.ordenar({ tipo: 'siguiente' });
  }
  Previous(): void {
    this.acciones.ordenar({ tipo: 'anterior' });
  }
  Pause(): void {
    this.acciones.ordenar({ tipo: 'pausar' });
  }
  PlayPause(): void {
    this.acciones.ordenar({ tipo: 'alternar' });
  }
  Stop(): void {
    this.acciones.ordenar({ tipo: 'detener' });
  }
  Play(): void {
    this.acciones.ordenar({ tipo: 'reproducir' });
  }
  Seek(desplazamiento: bigint): void {
    this.acciones.ordenar({ tipo: 'desplazar', ms: Number(desplazamiento) / 1000 });
  }
  SetPosition(pista: string, posicion: bigint): void {
    const { pista: actual } = this.#estado;
    const ms = Number(posicion) / 1000;
    // If another song is already playing, the request comes late and is ignored (as the specification asks).
    if (pista !== rutaPista(actual) || ms < 0 || (actual && ms > actual.duracionMs)) return;
    this.acciones.ordenar({ tipo: 'posicionar', ms });
  }
  OpenUri(direccion: string): void {
    this.acciones.abrir(direccion);
  }
  Seeked(posicion: bigint): bigint {
    return posicion;
  }

  ponerMetadatos(metadatos: Record<string, Variant>): void {
    this.#metadatos = metadatos;
  }
}

const lectura = (signature: string) => ({ signature, access: 'read' as const });
const escritura = (signature: string) => ({ signature, access: 'readwrite' as const });

Reproduccion.configureMembers({
  properties: {
    PlaybackStatus: lectura('s'),
    LoopStatus: escritura('s'),
    Rate: escritura('d'),
    Shuffle: escritura('b'),
    Metadata: lectura('a{sv}'),
    Volume: escritura('d'),
    Position: lectura('x'),
    MinimumRate: lectura('d'),
    MaximumRate: lectura('d'),
    CanGoNext: lectura('b'),
    CanGoPrevious: lectura('b'),
    CanPlay: lectura('b'),
    CanPause: lectura('b'),
    CanSeek: lectura('b'),
    CanControl: lectura('b'),
  },
  methods: {
    Next: {},
    Previous: {},
    Pause: {},
    PlayPause: {},
    Stop: {},
    Play: {},
    Seek: { inSignature: 'x' },
    SetPosition: { inSignature: 'ox' },
    OpenUri: { inSignature: 's' },
  },
  signals: { Seeked: { signature: 'x' } },
});

/** Properties whose changes are announced. Not `Position`: the specification forbids it. */
const ANUNCIADAS = [
  'PlaybackStatus',
  'LoopStatus',
  'Shuffle',
  'Volume',
  'CanGoNext',
  'CanGoPrevious',
  'CanPlay',
  'CanPause',
  'CanSeek',
] as const;

const firmaPista = (p: Pista | null): string =>
  p
    ? [p.fuente, p.id, p.titulo, p.artista, p.album, Math.round(p.duracionMs / 1000), p.caratula].join('\n')
    : '';

/** Publishes katxi on MPRIS: media panel, keyboard keys, `playerctl`, KDE Connect… */
export class Mpris {
  readonly #interfaz: Reproduccion;
  readonly #cancelar: (() => void)[] = [];
  #publicado: Record<string, unknown> = {};
  #turno = 0;
  /** The last thing announced about the song. Null until published. */
  #firma: string | null = null;
  #nombre = '';
  #cargaba = false;

  constructor(
    private readonly bus: Bus,
    private readonly reproductor: Reproductor,
    acciones: AccionesMpris,
  ) {
    this.#interfaz = new Reproduccion(reproductor, acciones);
    bus.conexion.export(RUTA, new Raiz(acciones));
    bus.conexion.export(RUTA, this.#interfaz);
    this.#cancelar.push(
      reproductor.al('estado', ({ pista, estado }) => {
        this.#anunciar();
        // For the panel, loading is already playing, and it counts the seconds by itself: when it really
        // starts, its clock is set right.
        if (this.#cargaba && estado === 'reproduciendo') this.#ponerEnHora(reproductor.posicionMs);
        this.#cargaba = estado === 'cargando';
        // The duration or the cover may be known a moment after starting.
        if (this.#firma !== null && firmaPista(pista) !== this.#firma) void this.#anunciarPista(pista);
      }),
      reproductor.al('pista', (pista) => void this.#anunciarPista(pista)),
      reproductor.al('salto', (ms) => this.#ponerEnHora(ms)),
    );
  }

  async publicar(): Promise<void> {
    const PRIMERO = 1;
    const SIN_COLA = 4;
    this.#nombre = NOMBRE;
    if ((await this.bus.conexion.requestName(NOMBRE, SIN_COLA)) !== PRIMERO) {
      // Another copy (for example, the development one): the specification provides for this suffix.
      this.#nombre = `${NOMBRE}.instance${process.pid}`;
      await this.bus.conexion.requestName(this.#nombre, SIN_COLA);
    }
    registro.info(`published as ${this.#nombre}`);
    this.#anunciar();
    await this.#anunciarPista(this.reproductor.estado.pista);
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    if (this.#nombre) void this.bus.conexion.releaseName(this.#nombre).catch(() => {});
  }

  #ponerEnHora(ms: number): void {
    this.#interfaz.Seeked(microsegundos(ms));
  }

  #anunciar(): void {
    const cambios: Record<string, unknown> = {};
    for (const nombre of ANUNCIADAS) {
      const valor = this.#interfaz[nombre];
      if (this.#publicado[nombre] !== valor) cambios[nombre] = valor;
    }
    if (Object.keys(cambios).length === 0) return;
    Object.assign(this.#publicado, cambios);
    anunciarCambios(this.#interfaz, cambios);
  }

  async #anunciarPista(pista: Pista | null): Promise<void> {
    const mio = ++this.#turno;
    this.#firma = firmaPista(pista);
    const caratula = pista ? ficheroCaratula(pista) : Promise.resolve(null);
    const pronta = await Promise.race([
      caratula,
      new Promise<undefined>((listo) => setTimeout(() => listo(undefined), ESPERA_CARATULA_MS)),
    ]);
    if (mio !== this.#turno) return;
    this.#ponerMetadatos(pista, pronta ?? null);
    if (pronta !== undefined) return;
    const tardia = await caratula;
    if (mio === this.#turno && tardia) this.#ponerMetadatos(pista, tardia);
  }

  #ponerMetadatos(pista: Pista | null, caratula: string | null): void {
    const Metadata = metadatosMpris(pista, caratula);
    this.#interfaz.ponerMetadatos(Metadata);
    anunciarCambios(this.#interfaz, { Metadata });
  }
}
