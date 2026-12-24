/** Domain types, common to the main process and the interface. They do not depend on Electron. */

export type IdFuente = 'apple' | 'local' | 'simulada';
export type Estado = 'detenido' | 'cargando' | 'reproduciendo' | 'pausado';
export type ModoRepetir = 'no' | 'todas' | 'una';

export interface Pista {
  /** Identifier within its source. */
  id: string;
  fuente: IdFuente;
  titulo: string;
  artista: string;
  album: string;
  artistaAlbum?: string;
  /** 0 when unknown (a radio station, for example). */
  duracionMs: number;
  /** `https://…` (Apple) or `katxi://app/caratula/…` (local and demo). */
  caratula?: string;
  url?: string;
  numero?: number;
  disco?: number;
  generos?: string[];
  compositor?: string;
  fecha?: string;
  explicita?: boolean;
  /** For display: "FLAC, 24 bit, 96 kHz". */
  calidad?: string;
}

export interface ElementoCola {
  /** Identifies the position in the queue: the same song may appear twice. */
  idCola: string;
  pista: Pista;
}

export interface Cola {
  elementos: ElementoCola[];
  /** Position of what is playing, or -1. */
  indice: number;
  /** Of a very long queue only what is near the current song travels: this is how much there is in total. */
  total?: { canciones: number; duracionMs: number };
}

/** What the source can do right now. The interface disables what it cannot. */
export interface Capacidades {
  reproducir: boolean;
  pausar: boolean;
  siguiente: boolean;
  anterior: boolean;
  posicionar: boolean;
  aleatorio: boolean;
  repetir: boolean;
  editarCola: boolean;
}

export interface EstadoReproduccion {
  fuente: IdFuente;
  estado: Estado;
  pista: Pista | null;
  /** Position measured at the instant `marca`. Between measurements it is calculated, not polled. */
  posicionMs: number;
  /** `Date.now()` of the measurement. */
  marca: number;
  volumen: number;
  silenciado: boolean;
  aleatorio: boolean;
  repetir: ModoRepetir;
  /** Whether what is playing is a favorite. Null: not known yet, or it cannot be marked. */
  favorita: boolean | null;
  /**
   * Something else has been requested and is still being fetched. Meanwhile, the previous one may still be
   * playing.
   */
  preparando: boolean;
  capacidades: Capacidades;
}

export const SIN_CAPACIDADES: Capacidades = {
  reproducir: false,
  pausar: false,
  siguiente: false,
  anterior: false,
  posicionar: false,
  aleatorio: false,
  repetir: false,
  editarCola: false,
};

export const COLA_VACIA: Cola = { elementos: [], indice: -1 };

export function estadoInicial(fuente: IdFuente): EstadoReproduccion {
  return {
    fuente,
    estado: 'detenido',
    pista: null,
    posicionMs: 0,
    marca: 0,
    volumen: 1,
    silenciado: false,
    aleatorio: false,
    repetir: 'no',
    favorita: null,
    preparando: false,
    capacidades: { ...SIN_CAPACIDADES },
  };
}

/** Current position calculated from the last measurement. */
export function posicionEn(
  estado: Pick<EstadoReproduccion, 'estado' | 'posicionMs' | 'marca' | 'pista'>,
  ahora = Date.now(),
): number {
  const avance = estado.estado === 'reproduciendo' ? Math.max(0, ahora - estado.marca) : 0;
  const posicion = estado.posicionMs + avance;
  const duracion = estado.pista?.duracionMs ?? 0;
  return duracion > 0 ? Math.min(posicion, duracion) : posicion;
}

/** Result of a check on Apple's page. */
export interface Comprobacion {
  id: string;
  /** If a critical one fails, katxi lets go of the controls and Apple Music remains a regular website. */
  critica: boolean;
  correcta: boolean;
  detalle?: string;
}

export type EstadoGancho = 'cargando' | 'conectado' | 'degradado' | 'sin-conexion';

export interface EstadoApple {
  /** The page has been requested. With local music it is not loaded until needed. */
  cargada: boolean;
  gancho: EstadoGancho;
  comprobaciones: Comprobacion[];
  versionMusicKit: string | null;
  sesionIniciada: boolean;
  /** MusicKit only offers 30-second previews (no session or no subscription). */
  soloMuestras: boolean;
  /** Quality requested from the page, in kilobits per second. */
  kbps: number | null;
  tienda: string | null;
  /** When the queue ends, Apple goes on with similar music. Null: not known yet. */
  autoplay: boolean | null;
  /** Without Widevine the page works, but full songs do not play. */
  widevine: EstadoWidevine;
  puedeAtras: boolean;
  puedeAdelante: boolean;
  url: string | null;
  errorCarga: string | null;
}

export type EstadoWidevine = 'instalando' | 'listo' | 'error' | 'no-disponible';

export type EstadoAtajos = 'inactivos' | 'portal' | 'x11' | 'rechazados' | 'no-disponibles';

/** What katxi has obtained from the desktop. */
export interface EstadoIntegracion {
  mpris: boolean;
  bandeja: boolean;
  notificaciones: 'botones' | 'simples' | 'no';
  atajos: EstadoAtajos;
  suspension: 'portal' | 'systemd' | 'chromium';
  autoarranque: boolean;
}

export interface Aspecto {
  oscuro: boolean;
  /** System accent color in hexadecimal (`#rrggbb`), if known. */
  acentoSistema: string | null;
}

/** Space the interface reserves for the Apple Music view, in logical pixels. */
export interface Rectangulo {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Short notice for the user; `clave` is a translation key. */
export interface Mensaje {
  tipo: 'info' | 'aviso' | 'error';
  clave: string;
  datos?: Record<string, string | number>;
}

export type EstadoTemporizador =
  | { tipo: 'apagado' }
  | { tipo: 'hora'; fin: number; suspender: boolean }
  | { tipo: 'cancion'; suspender: boolean };

export type PeticionTemporizador =
  | { tipo: 'apagado' }
  | { tipo: 'minutos'; minutos: number; suspender: boolean }
  | { tipo: 'cancion'; suspender: boolean };

export interface EstadoSonido {
  /** There is `pactl`: an output can be chosen. */
  disponible: boolean;
  ecualizador: 'inactivo' | 'activo' | 'error' | 'no-disponible';
  salidas: { nombre: string; descripcion: string; sistema: boolean }[];
}

export type EstadoDiscord = 'apagado' | 'falta-id' | 'sin-discord' | 'rechazado' | 'conectado';

/**
 * The project's Discord application, so that nobody has to create their own. The identifier is public. Empty:
 * everyone sets theirs in Settings.
 */
export const DISCORD_APLICACION = '';

export interface EstadoExtras {
  lastfm: { claves: boolean; conectado: boolean; pendientes: number };
  listenbrainz: { conectado: boolean; pendientes: number };
  discord: EstadoDiscord;
}

/** Addresses the interface may open outside. A closed list: never just any URL. */
export const PAGINAS = {
  lastfm: 'last.fm/api/account/create',
  listenbrainz: 'listenbrainz.org/settings',
  discord: 'discord.com/developers/applications',
  proyecto: 'github.com/wtfsilla/katxi',
  autoeq: 'github.com/jaakkopasanen/AutoEq/tree/master/results',
} as const;
export type PaginaExterna = keyof typeof PAGINAS;
