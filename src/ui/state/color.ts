/** Color arithmetic, with no state and no DOM. */

export function colorPrincipal(pixeles: Uint8ClampedArray): string | null {
  const cubos = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < pixeles.length; i += 4) {
    const [r = 0, g = 0, b = 0, a = 0] = pixeles.subarray(i, i + 4);
    if (a < 200) continue;
    // Buckets of 32 levels: joins nearly equal tones without mixing different colors.
    const clave = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const cubo = cubos.get(clave) ?? { n: 0, r: 0, g: 0, b: 0 };
    cubo.n += 1;
    cubo.r += r;
    cubo.g += g;
    cubo.b += b;
    cubos.set(clave, cubo);
  }
  let mejor: { nota: number; color: string } | null = null;
  for (const { n, r, g, b } of cubos.values()) {
    const media = [r / n, g / n, b / n];
    const viveza = (Math.max(...media) - Math.min(...media)) / 255;
    // Area prevails, but a vivid color beats a gray of similar size.
    const nota = n * (0.35 + viveza);
    if (!mejor || nota > mejor.nota) mejor = { nota, color: `rgb(${media.map(Math.round).join(' ')})` };
  }
  return mejor?.color ?? null;
}

/** Relative luminance (WCAG) of a `#rrggbb` color. */
export function luminancia(hex: string): number {
  const canal = (desde: number): number => {
    const v = parseInt(hex.slice(desde, desde + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

/** WCAG AA minimum contrast for normal text with white: (1 + 0.05) / (L + 0.05) = 4.5. */
const LUMINANCIA_CON_BLANCO = 0.183;
/** Above this, the color is so light that dark text suits it better than darkening it. */
const LUMINANCIA_CLARA = 0.36;

/** Background and text for whatever is filled with the accent, always legible. */
export function relleno(acento: string): { fondo: string; texto: string } {
  if (luminancia(acento) > LUMINANCIA_CLARA) return { fondo: acento, texto: '#14181b' };
  const canales = [1, 3, 5].map((i) => parseInt(acento.slice(i, i + 2), 16));
  let fondo = acento;
  for (let k = 0.98; luminancia(fondo) > LUMINANCIA_CON_BLANCO; k -= 0.02) {
    fondo = `#${canales
      .map((c) =>
        Math.round(c * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  }
  return { fondo, texto: '#ffffff' };
}

/**
 * With these luminances the accent stands out on the background of any theme: 3 to 1, as WCAG asks for icons.
 */
const ACENTO_CLARO_MAXIMO = 0.2;
const ACENTO_OSCURO_MINIMO = 0.26;

/**
 * Accent color taken from the cover: its hue, with a lightness that reads on the theme. Null if it is almost
 * gray, which would say nothing as an accent.
 */
export function acentoDe(color: string, oscuro: boolean): string | null {
  const [r = 0, g = 0, b = 0] = (color.match(/\d+/g) ?? []).map((n) => Number(n) / 255);
  const alto = Math.max(r, g, b);
  const bajo = Math.min(r, g, b);
  const croma = alto - bajo;
  if (croma < 0.09) return null;
  const tono =
    alto === r ? ((g - b) / croma + 6) % 6 : alto === g ? (b - r) / croma + 2 : (r - g) / croma + 4;
  const viveza = Math.min(0.85, Math.max(0.5, croma / (1 - Math.abs(alto + bajo - 1) + 0.001)));
  // HSL to RGB conversion, with the hue in sixths of a turn.
  const conClaridad = (claridad: number): string => {
    const c = (1 - Math.abs(2 * claridad - 1)) * viveza;
    const canal = (n: number): string => {
      const k = (n + tono * 2) % 12;
      const v = claridad - (c / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(v * 255)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${canal(0)}${canal(8)}${canal(4)}`;
  };
  // At equal lightness, a yellow shines much more than a blue: it is corrected until it reads.
  let claridad = oscuro ? 0.66 : 0.4;
  let elegido = conClaridad(claridad);
  while (oscuro ? luminancia(elegido) < ACENTO_OSCURO_MINIMO : luminancia(elegido) > ACENTO_CLARO_MAXIMO) {
    claridad += oscuro ? 0.02 : -0.02;
    elegido = conClaridad(claridad);
  }
  return elegido;
}
