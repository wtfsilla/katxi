import type { AccionAtajo } from './shortcuts';
import type {
  AlbumLocal,
  Ambito,
  ArtistaLocal,
  EstadoBiblioteca,
  GeneroLocal,
  ListaLocal,
  OrdenCanciones,
} from './library';
import type { ModoAbrir, Resultado } from './search';
import type { CambioConfig, Config } from './config';
import type { Estadisticas, Periodo } from './statistics';
import type { Letra } from './lyrics';
import type { Orden } from './commands';
import type {
  Aspecto,
  Cola,
  EstadoApple,
  EstadoExtras,
  PaginaExterna,
  EstadoIntegracion,
  EstadoReproduccion,
  EstadoSonido,
  EstadoTemporizador,
  IdFuente,
  Mensaje,
  PeticionTemporizador,
  Pista,
  Rectangulo,
} from './types';

/**
 * Contract between the interface and the main process.
 *
 * - `Peticiones`: the interface asks or commands and gets an answer.
 * - `Avisos`: the main process reports changes.
 *
 * Input data is validated in `src/main/ipc.ts`; here there are only types and names.
 */
export interface Peticiones {
  'instantanea:leer': { entrada: undefined; salida: Instantanea };
  orden: { entrada: Orden; salida: void };
  'fuente:elegir': { entrada: IdFuente; salida: void };
  'config:cambiar': { entrada: CambioConfig; salida: Config };
  /** Closes katxi and opens it again. */
  'sistema:reiniciar': { entrada: undefined; salida: void };
  'sistema:leer': { entrada: undefined; salida: EstadoIntegracion };
  'sistema:autoarranque': { entrada: boolean; salida: EstadoIntegracion };
  'sistema:atajos-globales': { entrada: boolean; salida: EstadoIntegracion };
  'apple:colocar': {
    entrada: {
      visible: boolean;
      rectangulo: Rectangulo;
      /** Corners, to match its card. */ radio: number;
    };
    salida: void;
  };
  /** Loads the page without showing it, if it was not loaded. */
  'apple:cargar': { entrada: undefined; salida: void };
  /** Shows on the page the album or artist of what is playing, or one of the account's playlists. */
  'apple:ver': { entrada: 'album' | 'artista' | { lista: string }; salida: void };
  /** The account's playlists. Null if the page is not ready or does not answer. */
  'apple:listas': { entrada: undefined; salida: Resultado[] | null };
  /** Adds a song to one of the account's playlists, or creates one with it. Says whether it worked. */
  'apple:a-lista': {
    entrada: { id: string; destino: { lista: string } | { nombre: string } };
    salida: boolean;
  };
  'apple:autoplay': { entrada: boolean; salida: void };
  'apple:navegar': { entrada: DestinoApple; salida: void };
  /** Hides Apple's view under a menu and returns a picture of it to use as background. */
  'apple:congelar': { entrada: undefined; salida: string | null };
  /** Theme colors, to dress the page like katxi. */
  'apple:colores': { entrada: ColoresTema; salida: void };
  'ventana:accion': { entrada: 'minimizar' | 'maximizar' | 'cerrar'; salida: void };
  /** Brings up the main window and goes to a screen. */
  'ventana:mostrar': { entrada: string; salida: void };
  'mini:alternar': { entrada: undefined; salida: void };
  /** Lyrics of what is playing. */
  /** `otraVez` forgets what was saved and searches again. */
  'letras:leer': { entrada: { otraVez: boolean }; salida: Letra | null };
  'letras:desfase': { entrada: { clave: string; ms: number }; salida: void };
  'temporizador:poner': { entrada: PeticionTemporizador; salida: void };
  buscar: { entrada: { fuente: IdFuente; texto: string }; salida: Resultado[] };
  abrir: { entrada: { resultado: Resultado; modo: ModoAbrir }; salida: void };
  /** Opens an Apple Music link. Returns whether it was one. */
  'enlace:abrir': { entrada: string; salida: boolean };
  /** Opens `custom.css` in the editor, creating it with a guide if it does not exist. */
  'css:abrir': { entrada: undefined; salida: void };

  'sonido:leer': { entrada: undefined; salida: EstadoSonido };

  /** Opens in the browser one of the pages where the keys are obtained. */
  'extras:abrir-pagina': { entrada: PaginaExterna; salida: void };
  'extras:leer': { entrada: undefined; salida: EstadoExtras };
  /** Saves the API keys and opens the browser to grant permission. */
  'lastfm:conectar': {
    entrada: { clave: string; secreto: string };
    salida: 'esperando' | 'clave-no-valida' | 'sin-red' | 'sin-cartera';
  };
  /** Checks whether permission has been granted in the browser. */
  'lastfm:completar': { entrada: undefined; salida: 'conectado' | 'esperando' | 'error' };
  'lastfm:desconectar': { entrada: undefined; salida: void };
  'listenbrainz:conectar': {
    entrada: string;
    salida: 'conectado' | 'clave-no-valida' | 'sin-red' | 'sin-cartera';
  };
  'listenbrainz:desconectar': { entrada: undefined; salida: void };
  'estadisticas:leer': { entrada: Periodo; salida: Estadisticas };
  'estadisticas:borrar': { entrada: undefined; salida: void };

  /** Plays files dragged onto the window. */
  'archivos:abrir': { entrada: string[]; salida: void };
  'biblioteca:estado': { entrada: undefined; salida: EstadoBiblioteca };
  /** `sugerida` adds the system's music folder; `otra` opens the dialog to choose one. */
  'biblioteca:anadir-carpeta': { entrada: 'sugerida' | 'otra'; salida: void };
  'biblioteca:quitar-carpeta': { entrada: string; salida: void };
  'biblioteca:escanear': { entrada: undefined; salida: void };
  'biblioteca:albumes': { entrada: { artista?: string; genero?: string }; salida: AlbumLocal[] };
  'biblioteca:artistas': { entrada: undefined; salida: ArtistaLocal[] };
  'biblioteca:generos': { entrada: undefined; salida: GeneroLocal[] };
  'biblioteca:canciones': { entrada: { ambito: Ambito; orden?: OrdenCanciones }; salida: Pista[] };
  'biblioteca:filtrar': { entrada: string; salida: Pista[] };
  'biblioteca:reproducir': { entrada: PeticionReproducir; salida: void };
  'listas:leer': { entrada: undefined; salida: ListaLocal[] };
  'listas:crear': { entrada: { nombre: string; pistas: string[] }; salida: number };
  'listas:renombrar': { entrada: { id: number; nombre: string }; salida: void };
  /** Reads M3U playlists chosen in a dialog. */
  'listas:importar': { entrada: undefined; salida: void };
  'listas:exportar': { entrada: number; salida: void };
  'listas:borrar': { entrada: number; salida: void };
  'listas:anadir': { entrada: { id: number; pistas: string[] }; salida: void };
  'listas:ordenar': { entrada: { id: number; pistas: string[] }; salida: void };
}

export interface PeticionReproducir {
  /** Which songs, or the exact list of identifiers just as seen on screen. */
  que: Ambito | { tipo: 'ids'; ids: string[] };
  /** Which one to start with. */
  desde?: string;
  modo: ModoAbrir;
  aleatorio?: boolean;
}

export type ColoresTema = Record<
  'fondo' | 'vista' | 'texto' | 'textoSuave' | 'linea' | 'acento' | 'sobreAcento',
  string
>;

export type DestinoApple =
  | 'atras'
  | 'adelante'
  | 'recargar'
  | 'inicio'
  | 'novedades'
  | 'radio'
  | 'biblioteca'
  | 'buscar'
  | 'iniciar-sesion';

export interface Avisos {
  estado: EstadoReproduccion;
  cola: Cola;
  config: Config;
  aspecto: Aspecto;
  apple: EstadoApple;
  /** Short message for the user (translation key and data). */
  mensaje: Mensaje;
  /** The main process asks to go to a screen (tray, miniplayer, links). */
  navegar: string;
  temporizador: EstadoTemporizador;
  mini: boolean;
  /** Custom style sheet, or an empty string. */
  css: string;
  /** Shortcut pressed with the focus on Apple's page. */
  atajo: AccionAtajo;
  biblioteca: EstadoBiblioteca;
  sonido: EstadoSonido;
  extras: EstadoExtras;
}

/** Everything the interface needs to paint for the first time. */
export interface Instantanea {
  estado: EstadoReproduccion;
  cola: Cola;
  config: Config;
  aspecto: Aspecto;
  apple: EstadoApple;
  fuentes: IdFuente[];
  idioma: string;
  version: string;
  temporizador: EstadoTemporizador;
  mini: boolean;
  css: string;
}

export type CanalPeticion = keyof Peticiones;
export type CanalAviso = keyof Avisos;

/** Forces the list to contain exactly the contract's channels. */
const canales = <T extends string>(lista: Record<T, true>): readonly T[] => Object.keys(lista) as T[];

export const CANALES_PETICION = canales<CanalPeticion>({
  'instantanea:leer': true,
  orden: true,
  'fuente:elegir': true,
  'config:cambiar': true,
  'sistema:reiniciar': true,
  'sistema:leer': true,
  'sistema:autoarranque': true,
  'sistema:atajos-globales': true,
  'apple:colocar': true,
  'apple:cargar': true,
  'apple:ver': true,
  'apple:listas': true,
  'apple:a-lista': true,
  'apple:autoplay': true,
  'apple:navegar': true,
  'apple:congelar': true,
  'apple:colores': true,
  'ventana:accion': true,
  'ventana:mostrar': true,
  'mini:alternar': true,
  'letras:leer': true,
  'letras:desfase': true,
  'temporizador:poner': true,
  buscar: true,
  abrir: true,
  'enlace:abrir': true,
  'css:abrir': true,
  'sonido:leer': true,
  'extras:abrir-pagina': true,
  'extras:leer': true,
  'lastfm:conectar': true,
  'lastfm:completar': true,
  'lastfm:desconectar': true,
  'listenbrainz:conectar': true,
  'listenbrainz:desconectar': true,
  'estadisticas:leer': true,
  'estadisticas:borrar': true,
  'archivos:abrir': true,
  'biblioteca:estado': true,
  'biblioteca:anadir-carpeta': true,
  'biblioteca:quitar-carpeta': true,
  'biblioteca:escanear': true,
  'biblioteca:albumes': true,
  'biblioteca:artistas': true,
  'biblioteca:generos': true,
  'biblioteca:canciones': true,
  'biblioteca:filtrar': true,
  'biblioteca:reproducir': true,
  'listas:leer': true,
  'listas:crear': true,
  'listas:renombrar': true,
  'listas:importar': true,
  'listas:exportar': true,
  'listas:borrar': true,
  'listas:anadir': true,
  'listas:ordenar': true,
});

export const CANALES_AVISO = canales<CanalAviso>({
  estado: true,
  cola: true,
  config: true,
  aspecto: true,
  apple: true,
  mensaje: true,
  navegar: true,
  temporizador: true,
  mini: true,
  css: true,
  atajo: true,
  biblioteca: true,
  sonido: true,
  extras: true,
});

/** What the preload exposes as `window.katxi`. */
export interface PuenteKatxi {
  pedir<C extends CanalPeticion>(
    canal: C,
    ...datos: Peticiones[C]['entrada'] extends undefined ? [] : [Peticiones[C]['entrada']]
  ): Promise<Peticiones[C]['salida']>;
  alRecibir<C extends CanalAviso>(canal: C, funcion: (datos: Avisos[C]) => void): () => void;
  /** Path on disk of a `File` dragged onto the window. Empty if it does not come from the disk. */
  rutaDe(archivo: object): string;
}
