import { BrowserWindow, app } from 'electron';
import { compilado, recurso } from '../resources';
import { ORIGEN_INTERFAZ } from '../protocol';
import { conectarInterfaz } from '../ipc';
import type { Bus } from '../linux/bus';
import type { MetodoVisible } from '../linux/always-on-top';
import { ponerSiempreVisible } from '../linux/always-on-top';
import { mostrarAlCargar } from './show';
import { recuperarSiCae } from './watch';
import { fondoVentana } from './main';

/** Fixed title: it is how Wayland compositors recognize it. */
export const TITULO_MINI = 'katxi – miniplayer';

export interface OpcionesMini {
  metodo: () => MetodoVisible;
  bus: () => Bus | null;
  siempreVisible: () => boolean;
  /** The compositor does not allow putting it above from outside. */
  alNoPoder: () => void;
  alCambiar: (abierto: boolean) => void;
}

/**
 * Little window with what is playing. Created when opened and destroyed when closed: hidden, it costs
 * nothing.
 */
export class VentanaMini {
  #ventana: BrowserWindow | null = null;

  constructor(private readonly opciones: OpcionesMini) {}

  get abierta(): boolean {
    return this.#ventana !== null;
  }

  get enFoco(): boolean {
    return this.#ventana?.isFocused() ?? false;
  }

  alternar(): void {
    if (this.#ventana) this.#ventana.close();
    else this.abrir();
  }

  abrir(): void {
    if (this.#ventana) {
      this.#ventana.show();
      return;
    }
    const ventana = new BrowserWindow({
      name: 'mini',
      windowStatePersistence: { bounds: true, displayMode: false },
      title: TITULO_MINI,
      width: 340,
      height: 96,
      minWidth: 240,
      minHeight: 80,
      maxWidth: 640,
      maxHeight: 700,
      frame: false,
      show: false,
      maximizable: false,
      fullscreenable: false,
      icon: recurso('icons', '256x256.png'),
      backgroundColor: fondoVentana(),
      webPreferences: {
        preload: compilado('preload', 'window.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    this.#ventana = ventana;
    conectarInterfaz(ventana.webContents);
    recuperarSiCae(ventana);
    ventana.webContents.on('will-navigate', (evento) => evento.preventDefault());
    ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ventana.on('page-title-updated', (evento) => evento.preventDefault());
    mostrarAlCargar(ventana, () => void this.aplicarSiempreVisible());
    ventana.on('closed', () => {
      this.#ventana = null;
      this.opciones.alCambiar(false);
    });
    const desarrollo = process.env['ELECTRON_RENDERER_URL'];
    void ventana.loadURL(`${!app.isPackaged && desarrollo ? desarrollo : ORIGEN_INTERFAZ}/mini.html`);
    this.opciones.alCambiar(true);
  }

  async aplicarSiempreVisible(): Promise<void> {
    const ventana = this.#ventana;
    if (!ventana) return;
    const activo = this.opciones.siempreVisible();
    // The compositor takes a moment to know about a newly created window.
    await new Promise((listo) => setTimeout(listo, 250));
    if (ventana.isDestroyed()) return;
    const hecho = await ponerSiempreVisible(ventana, activo, this.opciones.metodo(), this.opciones.bus());
    if (!hecho && activo) this.opciones.alNoPoder();
  }

  cerrar(): void {
    this.#ventana?.close();
  }
}
