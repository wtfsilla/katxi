import type { Orden } from './commands';
import { formatearTiempo } from './time';
import type { EstadoReproduccion } from './types';
import { posicionEn } from './types';

/** What is sent through the control socket, one JSON request per line. */
export type PeticionCli =
  | { tipo: 'orden'; orden: Orden }
  | { tipo: 'estado'; seguir: boolean }
  | { tipo: 'mostrar' }
  | { tipo: 'mini' }
  | { tipo: 'salir' }
  | { tipo: 'abrir'; enlace: string };

/**
 * Status for scripts. `text`, `alt`, `class`, `tooltip` and `percentage` are what a Waybar `custom` module
 * expects; the rest, for whatever is needed.
 */
export interface EstadoCli {
  text: string;
  alt: string;
  class: string;
  tooltip: string;
  percentage: number;
  status: 'playing' | 'paused' | 'stopped';
  title: string;
  artist: string;
  album: string;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  /** Null if it is not known or cannot be marked. */
  favorite: boolean | null;
  source: string;
}

export const sinKatxi = (idioma: IdiomaCli): EstadoCli => ({
  text: '',
  alt: 'stopped',
  class: 'stopped',
  tooltip: MENSAJES[idioma].cerrada,
  percentage: 0,
  status: 'stopped',
  title: '',
  artist: '',
  album: '',
  position: 0,
  duration: 0,
  volume: 0,
  muted: false,
  shuffle: false,
  repeat: 'off',
  favorite: null,
  source: '',
});

export function estadoCli(e: EstadoReproduccion): EstadoCli {
  const status =
    e.estado === 'reproduciendo' || e.estado === 'cargando'
      ? 'playing'
      : e.estado === 'pausado' && e.pista
        ? 'paused'
        : 'stopped';
  const posicion = posicionEn(e);
  const duracion = e.pista?.duracionMs ?? 0;
  const { titulo = '', artista = '', album = '' } = e.pista ?? {};
  return {
    text: [artista, titulo].filter(Boolean).join(' - '),
    alt: status,
    class: status,
    tooltip: [titulo, artista, album].filter(Boolean).join('\n'),
    percentage: duracion > 0 ? Math.round((posicion / duracion) * 100) : 0,
    status,
    title: titulo,
    artist: artista,
    album,
    position: Math.round(posicion / 1000),
    duration: Math.round(duracion / 1000),
    volume: Math.round(e.volumen * 100),
    muted: e.silenciado,
    shuffle: e.aleatorio,
    repeat: e.repetir === 'una' ? 'one' : e.repetir === 'todas' ? 'all' : 'off',
    favorite: e.favorita,
    source: e.pista ? e.fuente : '',
  };
}

/** One line for a person to read. */
export function describirEstado(e: EstadoCli, idioma: IdiomaCli): string {
  if (!e.title) return MENSAJES[idioma].nada;
  const simbolo = e.status === 'playing' ? '▶' : '⏸';
  const tiempo = `${formatearTiempo(e.position * 1000)}${e.duration ? ` / ${formatearTiempo(e.duration * 1000)}` : ''}`;
  return `${simbolo} ${e.title}${e.artist ? `, ${e.artist}` : ''} (${tiempo})`;
}

export const AYUDA = {
  en: `Usage: katxi [command]

Without a command, opens katxi. With one, controls the one that is open:

  play, pause, toggle, stop     Play, pause, switch between both, stop
  next, previous                Next, previous
  seek +10 | -10 | 1:30         Go forward, back or to a point
  volume 50 | +5 | -5           Volume
  mute                          Mute or unmute
  shuffle [on|off]              Shuffle
  repeat [off|all|one]          Repeat
  favorite [on|off]             Add to favorites or remove
  status [--json] [--follow]    What is playing. --follow writes a line on every change
  open LINK | PATH              Open an Apple Music link, a song, an M3U playlist or a folder
  show, mini, quit              Show the window, the miniplayer, quit
  help, --version               This help, the version

  katxi --demo                  Open with made-up songs, without an account
  katxi --hidden                Open in the tray only
`,
  es: `Uso: katxi [orden]

Sin orden, abre katxi. Con ella, controla la que está abierta:

  play, pause, toggle, stop     Reproducir, pausar, alternar, parar
  next, previous                Siguiente, anterior
  seek +10 | -10 | 1:30         Avanzar, retroceder o ir a un punto
  volume 50 | +5 | -5           Volumen
  mute                          Silenciar o quitar el silencio
  shuffle [on|off]              Orden aleatorio
  repeat [off|all|one]          Repetición
  favorite [on|off]             Añadir a favoritas o quitar
  status [--json] [--follow]    Qué suena. --follow escribe una línea con cada cambio
  open ENLACE | RUTA            Abrir un enlace de Apple Music, una canción, una lista M3U o una carpeta
  show, mini, quit              Mostrar la ventana, el miniplayer, salir
  help, --version               Esta ayuda, la versión

  katxi --demo                  Abrir con canciones inventadas, sin cuenta
  katxi --hidden                Abrir solo en la bandeja
`,
};

const MENSAJES = {
  en: {
    ayuda: 'Try "katxi help".',
    nada: 'Nothing is playing',
    cerrada: 'katxi is not open',
    tiempo: 'Missing time: seek +10, seek -10 or seek 1:30.',
    volumen: 'Missing volume, from 0 to 100: volume 50.',
    encender: (orden: string) => `${orden} accepts on or off.`,
    repetir: 'repeat accepts off, all or one.',
    enlace: 'Missing an Apple Music link or a file.',
  },
  es: {
    ayuda: 'Prueba «katxi help».',
    nada: 'No suena nada',
    cerrada: 'katxi no está abierta',
    tiempo: 'Falta el tiempo: seek +10, seek -10 o seek 1:30.',
    volumen: 'Falta el volumen, de 0 a 100: volume 50.',
    encender: (orden: string) => `${orden} admite on u off.`,
    repetir: 'repeat admite off, all u one.',
    enlace: 'Falta un enlace de Apple Music o un archivo.',
  },
};

export type IdiomaCli = keyof typeof MENSAJES;

/** The terminal speaks Spanish on systems in Spanish or Galician, and English everywhere else. */
export const idiomaCli = (entorno: Record<string, string | undefined>): IdiomaCli =>
  /^(es|gl)\b|^(es|gl)_/.test(entorno['LC_ALL'] || entorno['LC_MESSAGES'] || entorno['LANG'] || '')
    ? 'es'
    : 'en';

const NOMBRES = new Set(
  (
    'play pause toggle stop next previous prev seek volume mute shuffle repeat favorite status open show mini quit ' +
    'help --help -h --version'
  ).split(' '),
);

/** Whether the first argument is a command-line command (and not a link or an option). */
export const esOrdenCli = (argumento: string | undefined): boolean => NOMBRES.has(argumento ?? '');

export interface AccionCli {
  peticion?: PeticionCli;
  json?: boolean;
  /** Text to show and exit. */
  texto?: string;
  error?: boolean;
}

const orden = (o: Orden): AccionCli => ({ peticion: { tipo: 'orden', orden: o } });

const DIA_MS = 86_400_000;

/** `90`, `1:30` or `1:02:30`, in milliseconds. */
function leerTiempo(texto: string): number | null {
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(texto)) return null;
  const ms = texto.split(':').reduce((total, parte) => total * 60 + Number(parte), 0) * 1000;
  return ms <= DIA_MS ? ms : null;
}

export function interpretar(argumentos: readonly string[], version: string, idioma: IdiomaCli): AccionCli {
  const dice = MENSAJES[idioma];
  const mal = (texto: string): AccionCli => ({ texto: `${texto}\n${dice.ayuda}`, error: true });
  const [nombre = '', valor, ...resto] = argumentos;
  const opciones = new Set(argumentos.slice(1));
  switch (nombre) {
    case 'play':
      return orden({ tipo: 'reproducir' });
    case 'pause':
      return orden({ tipo: 'pausar' });
    case 'toggle':
      return orden({ tipo: 'alternar' });
    case 'stop':
      return orden({ tipo: 'detener' });
    case 'next':
      return orden({ tipo: 'siguiente' });
    case 'previous':
    case 'prev':
      return orden({ tipo: 'anterior' });
    case 'mute':
      return orden({ tipo: 'silenciar' });
    case 'seek': {
      const ms = leerTiempo((valor ?? '').replace(/^[+-]/, ''));
      if (ms === null) return mal(dice.tiempo);
      if (valor?.startsWith('+')) return orden({ tipo: 'desplazar', ms });
      if (valor?.startsWith('-')) return orden({ tipo: 'desplazar', ms: -ms });
      return orden({ tipo: 'posicionar', ms });
    }
    case 'volume': {
      const n = Number((valor ?? '').replace(/%$/, ''));
      if (!valor || !Number.isFinite(n) || Math.abs(n) > 100) return mal(dice.volumen);
      return /^[+-]/.test(valor)
        ? orden({ tipo: 'volumen-relativo', delta: n / 100 })
        : orden({ tipo: 'volumen', valor: n / 100 });
    }
    case 'shuffle':
      if (valor && !['on', 'off'].includes(valor)) return mal(dice.encender('shuffle'));
      return orden({ tipo: 'aleatorio', ...(valor ? { activo: valor === 'on' } : {}) });
    case 'repeat': {
      const modos = { off: 'no', all: 'todas', one: 'una' } as const;
      if (valor && !Object.hasOwn(modos, valor)) return mal(dice.repetir);
      return orden({ tipo: 'repetir', ...(valor ? { modo: modos[valor as keyof typeof modos] } : {}) });
    }
    case 'favorite':
      if (valor && !['on', 'off'].includes(valor)) return mal(dice.encender('favorite'));
      return orden({ tipo: 'favorita', ...(valor ? { activo: valor === 'on' } : {}) });
    case 'status':
      return {
        peticion: { tipo: 'estado', seguir: opciones.has('--follow') || opciones.has('-f') },
        json: opciones.has('--json') || opciones.has('-j'),
      };
    case 'open':
      return valor && resto.length === 0 ? { peticion: { tipo: 'abrir', enlace: valor } } : mal(dice.enlace);
    case 'show':
      return { peticion: { tipo: 'mostrar' } };
    case 'mini':
      return { peticion: { tipo: 'mini' } };
    case 'quit':
      return { peticion: { tipo: 'salir' } };
    case '--version':
      return { texto: `katxi ${version}` };
    default:
      return { texto: AYUDA[idioma] };
  }
}
