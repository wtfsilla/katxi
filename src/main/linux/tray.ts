import { Menu, Tray, nativeImage } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import type { Config } from '@shared/config';
import type { Traductor } from '@shared/i18n/index';
import type { Orden } from '@shared/commands';
import type { EstadoReproduccion } from '@shared/types';
import { recurso } from '../resources';
import type { Reproductor } from '../player';
import type { Bus } from './bus';

const VIGILANTE = 'org.kde.StatusNotifierWatcher';

export interface OpcionesBandeja {
  traducir: () => Traductor;
  icono: () => Config['sistema']['iconoBandeja'];
  panelOscuro: () => boolean;
  ordenar: (orden: Orden) => void;
  alternarVentana: () => void;
  salir: () => void;
}

export const recortar = (texto: string, max = 48): string =>
  texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;

/** Tray icon (StatusNotifierItem) with the basic controls. */
export class Bandeja {
  #bandeja: Tray | null = null;
  #disponible = false;
  #firma = '';
  readonly #cancelar: (() => void)[] = [];

  constructor(
    private readonly bus: Bus | null,
    private readonly reproductor: Reproductor,
    private readonly opciones: OpcionesBandeja,
  ) {
    this.#cancelar.push(reproductor.al('estado', (estado) => this.#actualizarMenu(estado)));
  }

  /** There is a panel showing it. Without one (GNOME with no extension) the window must not be hidden. */
  get disponible(): boolean {
    return this.#disponible;
  }

  async crear(): Promise<void> {
    if (this.bus) {
      this.#cancelar.push(this.bus.alCambiarDueno(VIGILANTE, (si) => (this.#disponible = si)));
      this.#disponible = await this.bus.tieneDueno(VIGILANTE);
    }
    this.#bandeja = new Tray(this.#imagen());
    this.#bandeja.setToolTip('katxi');
    this.#bandeja.on('click', () => this.opciones.alternarVentana());
    this.refrescar();
  }

  /** After changing the language, the panel's theme or the chosen icon. */
  refrescar(): void {
    this.#firma = '';
    this.#bandeja?.setImage(this.#imagen());
    this.#actualizarMenu(this.reproductor.estado);
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    this.#bandeja?.destroy();
    this.#bandeja = null;
  }

  #imagen(): Electron.NativeImage {
    const elegido = this.opciones.icono();
    if (elegido === 'color') return nativeImage.createFromPath(recurso('icons', '24x24.png'));
    const claro = elegido === 'claro' || (elegido === 'auto' && this.opciones.panelOscuro());
    return nativeImage.createFromPath(recurso('tray', `${claro ? 'light' : 'dark'}.png`));
  }

  #actualizarMenu({ pista, estado, capacidades }: EstadoReproduccion): void {
    const bandeja = this.#bandeja;
    if (!bandeja) return;
    const suena = estado === 'reproduciendo' || estado === 'cargando';
    // Rebuilding the menu is expensive and closes it if open: only if something visible changes.
    const firma = [pista?.titulo, pista?.artista, suena, capacidades.reproducir, capacidades.siguiente].join(
      '|',
    );
    if (firma === this.#firma) return;
    this.#firma = firma;

    const t = this.opciones.traducir();
    const { ordenar } = this.opciones;
    const plantilla: MenuItemConstructorOptions[] = [
      ...(pista
        ? [
            { label: recortar(pista.titulo), enabled: false },
            ...(pista.artista ? [{ label: recortar(pista.artista), enabled: false }] : []),
            { type: 'separator' as const },
          ]
        : []),
      {
        label: t(suena ? 'rep.pausar' : 'rep.reproducir'),
        enabled: capacidades.reproducir,
        click: () => ordenar({ tipo: 'alternar' }),
      },
      {
        label: t('rep.siguiente'),
        enabled: capacidades.siguiente,
        click: () => ordenar({ tipo: 'siguiente' }),
      },
      { label: t('rep.anterior'), enabled: capacidades.anterior, click: () => ordenar({ tipo: 'anterior' }) },
      { type: 'separator' },
      { label: t('bandeja.alternarVentana'), click: () => this.opciones.alternarVentana() },
      { label: t('bandeja.salir'), click: () => this.opciones.salir() },
    ];
    bandeja.setContextMenu(Menu.buildFromTemplate(plantilla));
    bandeja.setToolTip(pista ? `${pista.titulo}\n${pista.artista}` : 'katxi');
  }
}
