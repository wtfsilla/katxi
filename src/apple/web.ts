/**
 * What we know about `music.apple.com`. If Apple changes its website, this is normally the place to fix it.
 */

export const ORIGEN = 'https://music.apple.com';
export const PARTICION = 'persist:apple-music';

/** Pages that may occupy the main view: the website and its sign-in. */
const DOMINIOS_NAVEGACION = new Set([
  'music.apple.com',
  'beta.music.apple.com',
  'auth.music.apple.com',
  'authorize.music.apple.com',
  'idmsa.apple.com',
  'appleid.apple.com',
]);

/** Domains that may open a window of their own during sign-in. */
const DOMINIOS_EMERGENTES = new Set([
  'auth.music.apple.com',
  'authorize.music.apple.com',
  'idmsa.apple.com',
  'appleid.apple.com',
]);

function anfitrionSeguro(url: string): string | null {
  try {
    const partes = new URL(url);
    if (partes.protocol !== 'https:' || partes.username || partes.password || partes.port) return null;
    return partes.hostname;
  } catch {
    return null;
  }
}

export const navegacionPermitida = (url: string): boolean =>
  DOMINIOS_NAVEGACION.has(anfitrionSeguro(url) ?? '');
export const emergentePermitida = (url: string): boolean =>
  DOMINIOS_EMERGENTES.has(anfitrionSeguro(url) ?? '');
export const esPaginaMusica = (url: string): boolean =>
  ['music.apple.com', 'beta.music.apple.com'].includes(anfitrionSeguro(url) ?? '');

/**
 * Who the page will talk to as soon as it opens. Connecting beforehand saves the handshake, which is the
 * longest wait.
 */
export const CONEXIONES = [ORIGEN, 'https://amp-api.music.apple.com', 'https://is1-ssl.mzstatic.com'];

/**
 * Country of the store before signing in; after that, the account says it. Electron does not know Linux's: it
 * is in the locale (`es_MX.UTF-8`).
 */
export function paisDe(entorno: Record<string, string | undefined>): string | null {
  // With the language set to English and everything else local, the country comes from measurements, money or
  // dates.
  for (const variable of ['LC_ALL', 'LC_ADDRESS', 'LC_MONETARY', 'LC_TIME', 'LANG']) {
    const pais = /^[a-z]{2,3}_([A-Z]{2})(?:[.@]|$)/.exec(entorno[variable] ?? '')?.[1];
    if (pais) return pais.toLowerCase();
  }
  return null;
}

/** Paths inside the store: `/es/new`. */
export const RUTAS = {
  inicio: 'home',
  novedades: 'new',
  radio: 'radio',
  biblioteca: 'library/recently-added',
  buscar: 'search',
} as const;

/**
 * Internal path (`/es/album/…?i=1`) of an Apple Music link, or null if it is not one. Accepts the schemes
 * Apple uses to open its application.
 */
export function rutaDeEnlace(enlace: string): string | null {
  const normal = enlace.trim().replace(/^(itmss?|musics?):\/\//i, 'https://');
  if (!esPaginaMusica(normal)) return null;
  const partes = new URL(normal);
  partes.searchParams.delete('app');
  partes.searchParams.delete('at');
  // With two slashes, `//other.site` would stop being a path and become another website.
  return `${partes.pathname.replace(/^\/+/, '/')}${partes.search}`;
}

export const SELECTORES = {
  barra: '[data-testid="player-bar"], .player-bar, amp-chrome-player',
  iniciarSesion: '[data-testid="sign-in-button"], button.signin',
  audio: '#apple-music-player',
  /** A song in an album, a playlist or the library. */
  fila: '[data-testid="track-list-item"], [data-testid="library-track"]',
  /** Its title. For songs in the catalog it is a link to their own page. */
  tituloFila: '[data-testid="track-title"], .library-track-name__text',
} as const;

/**
 * The best Apple's website offers: AAC at 256 kbps. There is no lossless sound outside its own applications.
 */
export const KBPS_MAXIMOS = 256;

/** Hides Apple's playback bar: katxi provides its own. */
export const CSS_SIN_BARRA = `
  [data-testid="player-bar"], .player-bar { display: none !important; }
  /* El contenido reserva hueco abajo para esa barra. */
  .scrollable-page, .content-container { padding-bottom: 0 !important; }
`;

/** Invitations to open an application that does not exist on Linux. */
export const CSS_BASE = `
  [data-testid="native-cta"], .native-cta, .upsell-banner--native { display: none !important; }
`;

/** katxi colors taken to the page. They are CSS values already validated. */
export interface ColoresWeb {
  fondo: string;
  vista: string;
  texto: string;
  textoSuave: string;
  linea: string;
  acento: string;
  sobreAcento: string;
}

/** `#3daee9` to `61, 174, 233`, which is how one of Apple's variables wants it. */
const canales = (hex: string): string | null => {
  const partes = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return partes
    ? partes
        .slice(1)
        .map((c) => parseInt(c, 16))
        .join(', ')
    : null;
};

/** Dresses the page in katxi's theme by changing its variables, without touching its structure. */
export function cssTema(c: ColoresWeb): string {
  const rgb = canales(c.acento);
  return `
  :root {
    --pageBG: ${c.vista} !important;
    --systemPrimary: ${c.texto} !important;
    --systemSecondary: ${c.textoSuave} !important;
    --labelDivider: ${c.linea} !important;
    --keyColor: ${c.acento} !important;
    --keyColorBG: ${c.acento} !important;
    --keyAccentColor: ${c.acento} !important;
    /* Fondo y texto de los botones grandes, como el de reproducir una lista: siempre a juego. */
    --musicKeyColor: ${c.acento} !important;
    --button-pill-background-color: ${c.acento} !important;
    --button-pill-color: ${c.sobreAcento} !important;
    ${rgb ? `--keyColor-rgb: ${rgb} !important;` : ''}
  }
  body { background-color: ${c.vista} !important; }
  /* La lateral de Apple, del mismo color que la tarjeta de katxi que la contiene. */
  .navigation, [data-testid="navigation"] {
    background-color: ${c.vista} !important;
    backdrop-filter: none !important;
  }
  footer { background-color: ${c.vista} !important; }
  /* La misma barra que katxi: con \`scrollbar-color\` Chromium dibuja flechas en los extremos. */
  html { scrollbar-width: auto !important; scrollbar-color: auto !important; }
  ::-webkit-scrollbar { width: 11px; height: 11px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { border: 3px solid transparent; border-radius: 6px; background: ${c.linea} content-box; }
  ::-webkit-scrollbar-thumb:hover { background-color: ${c.textoSuave}; }
`;
}
