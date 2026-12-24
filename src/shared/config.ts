import { z } from 'zod';
import type { AccionAtajo } from './shortcuts';
import { ACCIONES_ATAJO, ATAJOS_INICIALES } from './shortcuts';
import { BANDAS, GANANCIA_MAXIMA, PLANO } from './equalizer';
import { PAGINAS_INICIO, TEMAS } from './options';

/**
 * Settings schema. Each field has a default value and `catch`: a value broken by hand in the JSON goes back
 * to the default without losing the rest.
 */
const opcion = <const T extends readonly [string, ...string[]]>(valores: T, defecto: T[number]) =>
  z.enum(valores).catch(defecto as never);

/** A missing or broken group is rebuilt in full with its default values. */
const grupo = <T extends z.ZodRawShape>(campos: T) => {
  const objeto = z.object(campos);
  return objeto.catch(() => objeto.parse({}));
};

const logico = (defecto: boolean) => z.boolean().catch(defecto);
const numero = (min: number, max: number, defecto: number) => z.number().min(min).max(max).catch(defecto);

const ganancias = z
  .array(z.number().min(-GANANCIA_MAXIMA).max(GANANCIA_MAXIMA))
  .length(BANDAS.length)
  .catch(() => [...PLANO]);

export const esquemaConfig = z.object({
  idioma: opcion(['sistema', 'es', 'gl', 'en'], 'sistema'),
  fuentePreferida: opcion(['apple', 'local', 'simulada'], 'apple'),
  volumen: numero(0, 1, 0.8),
  /** They apply to everything that plays, wherever it comes from. */
  aleatorio: logico(false),
  repetir: opcion(['no', 'todas', 'una'], 'no'),
  apple: grupo({
    /** Country of the store (`es`, `mx`…). Empty: the system's. */
    tienda: z
      .string()
      .regex(/^([a-z]{2})?$/)
      .catch(''),
    paginaInicio: opcion(PAGINAS_INICIO, 'novedades'),
    ultimaRuta: z.string().max(500).catch(''),
    ocultarBarraReproduccion: logico(true),
    /** After five minutes paused, stops taking up the account's playback slot. */
    soltarEnPausa: logico(true),
    integrarTema: logico(true),
    /** One click on a song in a playlist plays it. On the page it takes two. */
    unClic: logico(true),
  }),
  ventana: grupo({
    barraTitulo: opcion(['integrada', 'sistema', 'ninguna'], 'integrada'),
    cerrarABandeja: logico(true),
    iniciarOculta: logico(false),
    plataforma: opcion(['auto', 'wayland', 'x11'], 'auto'),
  }),
  biblioteca: grupo({
    carpetas: z.array(z.string().startsWith('/').max(4096)).max(50).catch([]),
  }),
  audio: grupo({
    /** `auto`: by album if an album is being played through, by song if not. */
    replayGain: opcion(['auto', 'album', 'pista', 'no'], 'auto'),
    preamplificador: numero(-12, 12, 0),
    /** Name of the sound output. Empty: the system's. */
    salida: z.string().max(300).catch(''),
    ecualizador: grupo({
      activo: logico(false),
      ganancias,
      /** Those saved by the user. */
      propios: z
        .array(z.object({ nombre: z.string().min(1).max(60), ganancias }))
        .max(50)
        .catch([]),
    }),
  }),
  extras: grupo({
    lastfm: logico(false),
    lastfmUsuario: z.string().max(100).catch(''),
    listenbrainz: logico(false),
    listenbrainzUsuario: z.string().max(100).catch(''),
    discord: logico(false),
    /** Public identifier of the Discord application. It is not a secret. */
    discordAplicacion: z
      .string()
      .regex(/^\d{0,25}$/)
      .catch(''),
    discordBoton: logico(true),
    /** What the member list shows: "Listening to …". */
    discordMuestra: opcion(['katxi', 'cancion', 'artista'], 'katxi'),
    estadisticas: logico(true),
  }),
  sistema: grupo({
    notificaciones: logico(true),
    /** Also notify when katxi is in the foreground. */
    notificarConFoco: logico(false),
    atajosGlobales: logico(false),
    evitarSuspension: logico(true),
    iconoBandeja: opcion(['auto', 'claro', 'oscuro', 'color'], 'auto'),
  }),
  aspecto: grupo({
    modo: opcion(['sistema', 'claro', 'oscuro'], 'sistema'),
    tema: opcion(TEMAS, 'breeze'),
    origenAcento: opcion(['sistema', 'tema', 'caratula', 'propio'], 'sistema'),
    acento: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .catch('#3daee9'),
    escala: numero(0.75, 1.75, 1),
    /** Name of an installed typeface. Empty: the desktop's. */
    fuente: z
      .string()
      .regex(/^[\p{L}\d .-]{0,60}$/u)
      .catch(''),
    lateral: opcion(['estrecha', 'ancha'], 'estrecha'),
    lateralOculta: logico(false),
    /** Your playlists, in the wide sidebar. */
    lateralListas: logico(true),
    /** Separate: each area is a card. Joined: edge to edge, with a line between them. */
    paneles: opcion(['separados', 'unidos'], 'separados'),
    esquinas: opcion(['rectas', 'suaves', 'redondas'], 'suaves'),
    densidad: opcion(['compacta', 'normal', 'amplia'], 'normal'),
    /** Where the song is at: under the buttons, or on a line across the whole bar. */
    progreso: opcion(['centro', 'linea'], 'centro'),
    /** When the window takes the color of the cover. */
    tinte: opcion(['sonando', 'siempre', 'nunca'], 'sonando'),
    animaciones: logico(true),
    /** Applies `custom.css` from the configuration folder. */
    cssPropio: logico(true),
  }),
  mini: grupo({
    siempreVisible: logico(true),
  }),
  reproduciendo: grupo({
    /** Panel next to the cover. */
    panel: opcion(['letras', 'cola', 'nada'], 'letras'),
    tamanoLetra: opcion(['pequena', 'mediana', 'grande'], 'mediana'),
    alineacionLetra: opcion(['izquierda', 'centro'], 'izquierda'),
  }),
  /** For both Apple Music and your music. */
  listas: grupo({
    /** Clicking a song in a playlist or an album shuffles all of it, starting with that one. */
    clicAleatorio: logico(true),
  }),
  letras: grupo({
    /** Which is looked at first for Apple Music songs. The other is the fallback. */
    origen: opcion(['lrclib', 'apple'], 'lrclib'),
    /** Query LRCLIB. It receives the title, the artist, the album and the duration. */
    buscarEnInternet: logico(true),
  }),
  /** Empty string: no shortcut. */
  atajos: grupo(
    Object.fromEntries(
      ACCIONES_ATAJO.map((accion) => [accion, z.string().max(60).catch(ATAJOS_INICIALES[accion])]),
    ) as Record<AccionAtajo, z.ZodCatch<z.ZodString>>,
  ),
});

export type Config = z.infer<typeof esquemaConfig>;

export const CONFIG_INICIAL: Config = esquemaConfig.parse({});

/** Partial, nested change: `{ apple: { tienda: 'es' } }`. */
export type CambioConfig = {
  [K in keyof Config]?: Config[K] extends unknown[]
    ? Config[K]
    : Config[K] extends object
      ? Partial<Config[K]>
      : Config[K];
};

export function combinarConfig(actual: Config, cambio: CambioConfig): Config {
  const mezcla: Record<string, unknown> = { ...actual };
  for (const [clave, valor] of Object.entries(cambio)) {
    if (valor === undefined || !(clave in actual)) continue;
    const previo = mezcla[clave];
    mezcla[clave] = esObjeto(previo) && esObjeto(valor) ? { ...previo, ...valor } : valor;
  }
  return conservar(actual, esquemaConfig.parse(mezcla));
}

/**
 * Returns `nuevo`, but reusing the pieces of `previo` that are equal. That way comparing with `!==` is enough
 * to know which group changed: moving the volume does not reapply the theme.
 */
export function conservar<T>(previo: T, nuevo: T): T {
  if (Object.is(previo, nuevo)) return previo;
  if (Array.isArray(previo) && Array.isArray(nuevo)) {
    const lista = nuevo.map((x: unknown, i) => conservar<unknown>(previo[i], x));
    const igual = lista.length === previo.length && lista.every((x, i) => Object.is(x, previo[i]));
    return igual ? previo : (lista as T);
  }
  if (!esObjeto(previo) || !esObjeto(nuevo)) return nuevo;
  const claves = Object.keys(nuevo);
  const objeto = Object.fromEntries(claves.map((k) => [k, conservar(previo[k], nuevo[k])]));
  const igual =
    claves.length === Object.keys(previo).length && claves.every((k) => Object.is(objeto[k], previo[k]));
  return igual ? previo : (objeto as T);
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}
