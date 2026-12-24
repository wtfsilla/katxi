import type { Clave } from './i18n/es';

export type AccionGlobal =
  'alternar' | 'siguiente' | 'anterior' | 'subir-volumen' | 'bajar-volumen' | 'mostrar';

/**
 * Suggested global shortcuts. Media keys are not here: they arrive by themselves through MPRIS. `portal` and
 * `electron` are the same combination in two notations.
 */
export const ATAJOS_GLOBALES: {
  id: AccionGlobal;
  texto: Clave;
  teclas: string[];
  portal: string;
  electron: string;
}[] = [
  ['alternar', 'atajo.alternar', 'space', 'Space', '␣'],
  ['siguiente', 'rep.siguiente', 'Right', 'Right', '→'],
  ['anterior', 'rep.anterior', 'Left', 'Left', '←'],
  ['subir-volumen', 'atajo.subirVolumen', 'Up', 'Up', '↑'],
  ['bajar-volumen', 'atajo.bajarVolumen', 'Down', 'Down', '↓'],
  ['mostrar', 'atajo.mostrar', 'k', 'K', 'K'],
].map(([id, texto, portal, electron, tecla]) => ({
  id: id as AccionGlobal,
  texto: texto as Clave,
  teclas: ['Ctrl', 'Alt', tecla ?? ''],
  portal: `CTRL+ALT+${portal}`,
  electron: `Control+Alt+${electron}`,
}));

// ------------------------------------------------------------------ Shortcuts inside katxi

export const ACCIONES_ATAJO = [
  'alternar',
  'siguiente',
  'anterior',
  'adelantar',
  'retroceder',
  'subir-volumen',
  'bajar-volumen',
  'silenciar',
  'aleatorio',
  'repetir',
  'favorita',
  'buscador',
  'reproduciendo',
  'letras',
  'cola',
  'mini',
  'lateral',
  'ajustes',
  'recargar',
] as const;

export type AccionAtajo = (typeof ACCIONES_ATAJO)[number];

export const TEXTO_ATAJO: Record<AccionAtajo, Clave> = {
  alternar: 'atajo.alternar',
  siguiente: 'rep.siguiente',
  anterior: 'rep.anterior',
  adelantar: 'atajo.adelantar',
  retroceder: 'atajo.retroceder',
  'subir-volumen': 'atajo.subirVolumen',
  'bajar-volumen': 'atajo.bajarVolumen',
  silenciar: 'rep.silenciar',
  aleatorio: 'rep.aleatorio',
  repetir: 'atajo.repetir',
  favorita: 'atajo.favorita',
  buscador: 'atajo.buscador',
  reproduciendo: 'nav.reproduciendo',
  letras: 'letras.titulo',
  cola: 'cola.titulo',
  mini: 'mini.titulo',
  lateral: 'atajo.lateral',
  ajustes: 'nav.ajustes',
  recargar: 'apple.recargar',
};

export const ATAJOS_INICIALES: Record<AccionAtajo, string> = {
  alternar: 'Space',
  siguiente: 'Ctrl+ArrowRight',
  anterior: 'Ctrl+ArrowLeft',
  adelantar: 'Shift+ArrowRight',
  retroceder: 'Shift+ArrowLeft',
  'subir-volumen': 'Ctrl+ArrowUp',
  'bajar-volumen': 'Ctrl+ArrowDown',
  silenciar: 'Ctrl+KeyM',
  aleatorio: 'Ctrl+KeyS',
  repetir: 'Ctrl+KeyR',
  favorita: 'Ctrl+KeyD',
  buscador: 'Ctrl+KeyK',
  reproduciendo: 'Ctrl+KeyP',
  letras: 'Ctrl+KeyL',
  cola: 'Ctrl+KeyJ',
  mini: 'Ctrl+Shift+KeyM',
  lateral: 'Ctrl+KeyB',
  ajustes: 'Ctrl+Comma',
  recargar: 'F5',
};

export interface Pulsacion {
  codigo: string;
  ctrl: boolean;
  alt: boolean;
  mayus: boolean;
  meta: boolean;
}

const MODIFICADORAS = /^(Control|Alt|Shift|Meta|OS|AltGraph|CapsLock|Fn)/;

/**
 * Writes a key press as `Ctrl+Shift+KeyM`. It uses the key's position (`code`), so it does not depend on the
 * keyboard layout. Null if there are only modifiers.
 */
export function combinacion({ codigo, ctrl, alt, mayus, meta }: Pulsacion): string | null {
  if (!codigo || MODIFICADORAS.test(codigo)) return null;
  return [ctrl && 'Ctrl', alt && 'Alt', mayus && 'Shift', meta && 'Meta', codigo].filter(Boolean).join('+');
}

export function accionDe(atajos: Record<AccionAtajo, string>, pulsada: string | null): AccionAtajo | null {
  if (!pulsada) return null;
  return ACCIONES_ATAJO.find((accion) => atajos[accion] === pulsada) ?? null;
}

/** Without Ctrl, Alt or a function key, the shortcut must not act while typing. */
export const esTeclaDeEscritura = (atajo: string): boolean =>
  !/(^|\+)(Ctrl|Alt|Meta)\+/.test(`${atajo}`) && !/^F\d+$/.test(atajo);

const NOMBRES: Record<string, string> = {
  Shift: 'Mayús',
  Meta: 'Super',
  Space: 'Espacio',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Comma: ',',
  Period: '.',
  Slash: '-',
  Minus: '-',
  Equal: '=',
  Enter: 'Intro',
  Delete: 'Supr',
  Backspace: 'Retroceso',
  Escape: 'Esc',
};

/** What changes on an English keyboard. */
const NOMBRES_EN: Record<string, string> = {
  ...NOMBRES,
  Shift: 'Shift',
  Space: 'Space',
  Slash: '/',
  Enter: 'Enter',
  Delete: 'Del',
  Backspace: 'Backspace',
};

/** In Galician it is said differently, even though the keyboard is the same. */
const NOMBRES_GL: Record<string, string> = { ...NOMBRES, Shift: 'Maiús', Space: 'Espazo' };

const nombresDe = (idioma: string): Record<string, string> =>
  idioma.startsWith('en') ? NOMBRES_EN : idioma.startsWith('gl') ? NOMBRES_GL : NOMBRES;

/** The keys of a shortcut, as read on the keyboard. */
export const teclasDe = (atajo: string, idioma = 'es'): string[] =>
  atajo
    ? atajo.split('+').map((tecla) => nombresDe(idioma)[tecla] ?? tecla.replace(/^(Key|Digit|Numpad)/, ''))
    : [];
