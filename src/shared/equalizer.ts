/** Ten-band graphic equalizer: pure calculation, shared by the interface and the engine. */

export const BANDAS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16_000] as const;
export const GANANCIA_MAXIMA = 12;
/** One octave wide per band. */
export const Q = Math.SQRT2;
export const PLANO: number[] = BANDAS.map(() => 0);

export const PREAJUSTES = {
  plano: PLANO,
  graves: [5, 4.5, 3.5, 2, 0.5, 0, 0, 0, 0, 0],
  gravesSuaves: [2.5, 2.5, 2, 1, 0, 0, 0, 0, 0, 0],
  agudos: [0, 0, 0, 0, 0, 0.5, 1.5, 3, 4, 4.5],
  sonrisa: [4, 3.5, 2, 0, -1.5, -1.5, 0, 2, 3.5, 4],
  voz: [-3, -2.5, -1.5, 0, 1.5, 3, 3, 2, 0.5, -0.5],
  rock: [3.5, 3, 1.5, 0, -1, -0.5, 1, 2.5, 3, 3],
  pop: [-1, 0, 1.5, 2.5, 2.5, 1.5, 0, -0.5, -0.5, -1],
  electronica: [4.5, 4, 1.5, 0, -1.5, 0.5, 0.5, 1.5, 3.5, 4],
  jazz: [2, 1.5, 0.5, 1, -1, -1, 0, 1, 2, 2.5],
  clasica: [2.5, 2, 1, 0, 0, 0, -0.5, -0.5, 1.5, 2.5],
  acustica: [2.5, 2.5, 1.5, 0.5, 1, 1, 1.5, 2, 1.5, 1],
  altavocesPequenos: [-6, 0, 4, 3, 1, 0, 0, 1, 2, 2],
  noche: [-6, -5, -3, -1, 0, 1, 1, 0, -2, -4],
} satisfies Record<string, number[]>;

export type Preajuste = keyof typeof PREAJUSTES;

/** Response in decibels of a peaking filter (R. Bristow-Johnson's formulas). */
function campana(hz: number, centro: number, ganancia: number, frecuencia: number): number {
  if (ganancia === 0) return 0;
  const a = 10 ** (ganancia / 40);
  const w0 = (2 * Math.PI * centro) / frecuencia;
  const alfa = Math.sin(w0) / (2 * Q);
  const b = [1 + alfa * a, -2 * Math.cos(w0), 1 - alfa * a] as const;
  const c = [1 + alfa / a, -2 * Math.cos(w0), 1 - alfa / a] as const;
  const w = (2 * Math.PI * hz) / frecuencia;
  const modulo = (k: readonly [number, number, number]): number =>
    Math.hypot(
      k[0] + k[1] * Math.cos(w) + k[2] * Math.cos(2 * w),
      k[1] * Math.sin(w) + k[2] * Math.sin(2 * w),
    );
  return 20 * Math.log10(modulo(b) / modulo(c));
}

/** How much the whole raises or lowers a frequency: neighboring bands add up. */
export const respuesta = (ganancias: readonly number[], hz: number, frecuencia = 48_000): number =>
  BANDAS.reduce((suma, centro, i) => suma + campana(hz, centro, ganancias[i] ?? 0, frecuencia), 0);

/** Curve from 20 Hz to 20 kHz, with the points spread the way they are heard (by octaves). */
export function curva(ganancias: readonly number[], puntos = 120): { hz: number; db: number }[] {
  return Array.from({ length: puntos }, (_, i) => {
    const hz = 20 * 1000 ** (i / (puntos - 1));
    return { hz, db: respuesta(ganancias, hz) };
  });
}

/**
 * How much everything must be lowered so that what goes up does not clip. Without this, a +6 in the bass of
 * an already loud song distorts.
 */
export function atenuacion(ganancias: readonly number[]): number {
  const maximo = Math.max(...curva(ganancias, 240).map((p) => p.db));
  return maximo > 0.05 ? -Math.ceil(maximo * 10) / 10 : 0;
}

/**
 * Reads an AutoEq correction in its ten fixed-band format ("FixedBandEQ"). They are the same bands and the
 * same width as katxi's, so it is used without approximating anything. Null if the text is not of that kind.
 */
export function leerAutoEq(texto: string): number[] | null {
  const ganancias: (number | undefined)[] = BANDAS.map(() => undefined);
  let filtros = 0;
  for (const [, tipo, hz, db, ancho] of texto.matchAll(
    /Filter\s+\d+:\s*ON\s+(\w+)\s+Fc\s+([\d.]+)\s*Hz\s+Gain\s+(-?[\d.]+)\s*dB\s+Q\s+([\d.]+)/gi,
  )) {
    filtros += 1;
    // AutoEq writes 62 Hz where katxi says 63: it is the same octave.
    const banda = BANDAS.findIndex((centro) => Math.abs(Number(hz) / centro - 1) < 0.03);
    if (tipo !== 'PK' || banda < 0 || Math.abs(Number(ancho) - Q) > 0.02 || !Number.isFinite(Number(db)))
      return null;
    ganancias[banda] = Math.min(GANANCIA_MAXIMA, Math.max(-GANANCIA_MAXIMA, Number(db)));
  }
  return filtros === BANDAS.length && ganancias.every((g) => g !== undefined) ? ganancias : null;
}
