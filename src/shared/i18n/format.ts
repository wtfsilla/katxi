/** Dates and numbers. Electron does not carry the data for every language: for Galician, none. */

const MESES_GL = [
  'xaneiro',
  'febreiro',
  'marzo',
  'abril',
  'maio',
  'xuño',
  'xullo',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'decembro',
];
const DIAS_GL = ['domingo', 'luns', 'martes', 'mércores', 'xoves', 'venres', 'sábado'];
/** Four-letter ones are not abbreviated. */
const corto = (nombre: string): string => (nombre.length <= 4 ? nombre : nombre.slice(0, 3));

/** The language Intl can write in: the requested one or, if missing, the closest. */
export function regional(idioma: string): string {
  // Always, so that it comes out the same where there is Galician data.
  if (/^(gl|eu|ast)/.test(idioma)) return 'es';
  return Intl.DateTimeFormat.supportedLocalesOf([idioma.replace('_', '-')])[0] ?? 'en';
}

export const formatearNumero = (n: number, idioma: string, opciones?: Intl.NumberFormatOptions): string =>
  n.toLocaleString(regional(idioma), opciones);

export function formatearFecha(fecha: Date, idioma: string, opciones: Intl.DateTimeFormatOptions): string {
  const partes = new Intl.DateTimeFormat(regional(idioma), opciones).formatToParts(fecha);
  if (!idioma.startsWith('gl')) return partes.map((p) => p.value).join('');
  // The order and the "de" are as in Spanish; only the names change.
  const nombre = (lista: string[], i: number, estilo: string | undefined): string =>
    estilo === 'short' ? corto(lista[i] ?? '') : (lista[i] ?? '');
  return partes
    .map(({ type, value }) => {
      if (type === 'month' && !/\d/.test(value)) return nombre(MESES_GL, fecha.getMonth(), opciones.month);
      if (type === 'weekday') return nombre(DIAS_GL, fecha.getDay(), opciones.weekday);
      return value;
    })
    .join('');
}
