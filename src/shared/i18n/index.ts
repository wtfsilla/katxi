import { en } from './en';
import { es } from './es';
import { gl } from './gl';
import type { Clave } from './es';

export type { Clave };
export type Datos = Record<string, string | number>;

const IDIOMAS: Record<string, Record<Clave, string>> = { es, en, gl };

/** Closest available language: `es-MX` uses `es`; anything unknown, English. */
export function elegirIdioma(preferido: string): string {
  const base = preferido.toLowerCase().split(/[-_]/)[0] ?? '';
  // Neighboring languages whose speakers usually prefer Spanish over English.
  if (['ca', 'eu', 'ast'].includes(base)) return 'es';
  return base in IDIOMAS ? base : 'en';
}

/**
 * The language of the texts with its region, if it has one: `es-MX` stays; `fr`, which is not there, becomes
 * `en`.
 */
export function idiomaVisible(preferido: string): string {
  const elegido = elegirIdioma(preferido);
  return preferido.toLowerCase().startsWith(elegido) ? preferido.replace('_', '-') : elegido;
}

export type Traductor = (clave: Clave, datos?: Datos) => string;

export function crearTraductor(idioma: string): Traductor {
  const textos = IDIOMAS[elegirIdioma(idioma)] ?? es;
  return (clave, datos) => rellenar(textos[clave] ?? es[clave] ?? clave, datos);
}

/** Replaces `{name}` with its value. */
export function rellenar(texto: string, datos: Datos = {}): string {
  return texto.replace(/\{(\w+)\}/g, (hueco, nombre: string) => String(datos[nombre] ?? hueco));
}

export const esClave = (texto: string): texto is Clave => texto in es;
