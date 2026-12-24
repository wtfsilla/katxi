import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { nativeTheme } from 'electron';
import type { Config } from '@shared/config';
import type { Aspecto } from '@shared/types';
import { Emisor } from '../emitter';
import type { Bus } from './bus';
import { desenvolver } from './bus';
import { PORTAL } from './portal';

const AJUSTES = 'org.freedesktop.portal.Settings';
const APARIENCIA = 'org.freedesktop.appearance';

const hex = (canales: readonly number[]): string =>
  `#${canales.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** The portal gives the accent as three numbers from 0 to 1; out of range means "no accent". */
export function acentoDelPortal(valor: unknown): string | null {
  if (!Array.isArray(valor) || valor.length !== 3) return null;
  const canales = valor.map(Number);
  return canales.every((c) => c >= 0 && c <= 1) ? hex(canales.map((c) => c * 255)) : null;
}

/** Plasma's accent color in `kdeglobals`, in case the portal does not give it. */
export function acentoDeKde(contenido: string): string | null {
  const general = /^\[General\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(contenido)?.[1] ?? '';
  const canales = /^AccentColor=(\d+),(\d+),(\d+)/m.exec(general)?.slice(1).map(Number);
  return canales?.every((c) => c <= 255) ? hex(canales) : null;
}

function leerKdeglobals(): string | null {
  try {
    const carpeta = process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config');
    return acentoDeKde(readFileSync(join(carpeta, 'kdeglobals'), 'utf8'));
  } catch {
    return null;
  }
}

/** The desktop's light/dark theme and accent color, the moment they change. */
export class AspectoSistema extends Emisor<{ cambio: Aspecto }> {
  #acento: string | null = leerKdeglobals();
  #oscuroEscritorio: boolean | null = null;
  #cancelar: () => void = () => {};

  constructor() {
    super();
    nativeTheme.on('updated', this.#alCambiar);
  }

  get actual(): Aspecto {
    return { oscuro: nativeTheme.shouldUseDarkColors, acentoSistema: this.#acento };
  }

  /** What the desktop panel uses, even if katxi has another theme forced. */
  get escritorioOscuro(): boolean {
    return this.#oscuroEscritorio ?? nativeTheme.shouldUseDarkColorsForSystemIntegratedUI;
  }

  async conectar(bus: Bus): Promise<void> {
    this.#cancelar = bus.alSenal(
      { interfaz: AJUSTES, senal: 'SettingChanged', ruta: PORTAL.ruta, arg0: APARIENCIA },
      ([, clave, valor]) => {
        this.#recoger(String(clave), desenvolver(valor));
        this.#alCambiar();
      },
    );
    try {
      const [grupos] = await bus.llamar({
        ...PORTAL,
        interfaz: AJUSTES,
        metodo: 'ReadAll',
        firma: 'as',
        datos: [[APARIENCIA]],
        arrancar: true,
        limiteMs: 8000,
      });
      const valores = (grupos as Record<string, Record<string, unknown>>)[APARIENCIA] ?? {};
      for (const [clave, valor] of Object.entries(valores)) this.#recoger(clave, desenvolver(valor));
      this.#alCambiar();
    } catch {
      // No portal: what kdeglobals and Chromium say is what is left.
    }
  }

  aplicar({ modo, tema }: Config['aspecto']): void {
    // "Night" only exists in dark.
    nativeTheme.themeSource =
      tema === 'noche' ? 'dark' : modo === 'sistema' ? 'system' : modo === 'oscuro' ? 'dark' : 'light';
  }

  cerrar(): void {
    this.#cancelar();
    nativeTheme.off('updated', this.#alCambiar);
  }

  readonly #alCambiar = (): void => this.emitir('cambio', this.actual);

  #recoger(clave: string, valor: unknown): void {
    if (clave === 'accent-color') this.#acento = acentoDelPortal(valor) ?? leerKdeglobals();
    // 0 no preference, 1 dark, 2 light.
    if (clave === 'color-scheme') this.#oscuroEscritorio = valor === 1 ? true : valor === 2 ? false : null;
  }
}
