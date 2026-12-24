import { BrowserWindow, app, nativeTheme } from 'electron';
import type { WebContentsView } from 'electron';
import type { Config } from '@shared/config';
import type { Rectangulo } from '@shared/types';
import { compilado, recurso } from '../resources';
import { ORIGEN_INTERFAZ } from '../protocol';
import { conectarInterfaz } from '../ipc';
import { mostrarAlCargar } from './show';
import { recuperarSiCae } from './watch';

export const ALTO_CABECERA = 44;

export interface OpcionesPrincipal {
  config: Config;
  oculta: boolean;
  /** Returns `true` if closing the window should only hide it. */
  alCerrar: () => boolean;
}

/** Frame colors before the interface loads, so that there is no flash. */
export const fondoVentana = (): string => (nativeTheme.shouldUseDarkColors ? '#202326' : '#eff0f1');
const colorSimbolos = (): string => (nativeTheme.shouldUseDarkColors ? '#fcfcfc' : '#232629');

export class VentanaPrincipal {
  readonly ventana: BrowserWindow;
  readonly #integrada: boolean;
  #escala: number;

  constructor(opciones: OpcionesPrincipal) {
    const { barraTitulo } = opciones.config.ventana;
    this.#integrada = barraTitulo === 'integrada';
    this.#escala = opciones.config.aspecto.escala;
    this.ventana = new BrowserWindow({
      name: 'principal',
      windowStatePersistence: true,
      width: 1180,
      height: 780,
      minWidth: 560,
      minHeight: 420,
      show: false,
      // If it starts in the tray, let the page know it is not visible: otherwise it would draw for nobody.
      paintWhenInitiallyHidden: !opciones.oculta,
      title: 'katxi',
      icon: recurso('icons', '256x256.png'),
      backgroundColor: fondoVentana(),
      autoHideMenuBar: true,
      ...(barraTitulo === 'integrada'
        ? {
            titleBarStyle: 'hidden',
            titleBarOverlay: this.#botones(),
          }
        : { frame: barraTitulo === 'sistema' }),
      webPreferences: {
        preload: compilado('preload', 'window.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    this.ventana.removeMenu();
    recuperarSiCae(this.ventana);
    const { webContents } = this.ventana;
    conectarInterfaz(webContents);
    webContents.on('will-navigate', (evento) => evento.preventDefault());
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    this.ventana.on('close', (evento) => {
      if (!opciones.alCerrar()) return;
      evento.preventDefault();
      this.ventana.hide();
    });
    if (this.#integrada) nativeTheme.on('updated', this.#pintarMarco);
    this.ventana.on('closed', () => nativeTheme.off('updated', this.#pintarMarco));
    if (!opciones.oculta) mostrarAlCargar(this.ventana);
  }

  async cargar(): Promise<void> {
    const desarrollo = process.env['ELECTRON_RENDERER_URL'];
    await this.ventana.loadURL(!app.isPackaged && desarrollo ? desarrollo : `${ORIGEN_INTERFAZ}/index.html`);
  }

  anadirVista(vista: WebContentsView): void {
    this.ventana.contentView.addChildView(vista);
  }

  /** Size of the whole interface. */
  escalar(escala: number): void {
    this.#escala = escala;
    this.ventana.webContents.setZoomFactor(escala);
    if (this.#integrada) this.#pintarMarco();
  }

  /** Limits the space requested by the interface to the real size of the window. */
  ajustar({ x, y, ancho, alto }: Rectangulo): Electron.Rectangle {
    const [anchoMax = 0, altoMax = 0] = this.ventana.getContentSize();
    const escala = this.ventana.webContents.getZoomFactor();
    const izquierda = Math.min(Math.round(x * escala), anchoMax);
    const arriba = Math.min(Math.round(y * escala), altoMax);
    return {
      x: izquierda,
      y: arriba,
      width: Math.max(0, Math.min(Math.round(ancho * escala), anchoMax - izquierda)),
      height: Math.max(0, Math.min(Math.round(alto * escala), altoMax - arriba)),
    };
  }

  mostrar(): void {
    if (this.ventana.isMinimized()) this.ventana.restore();
    this.ventana.show();
    this.ventana.focus();
  }

  /** What people expect when clicking the tray icon. */
  alternar(): void {
    if (this.ventana.isVisible() && !this.ventana.isMinimized() && this.ventana.isFocused())
      this.ventana.hide();
    else this.mostrar();
  }

  readonly #pintarMarco = (): void => {
    if (this.ventana.isDestroyed()) return;
    this.ventana.setBackgroundColor(fondoVentana());
    this.ventana.setTitleBarOverlay(this.#botones());
  };

  /** Electron paints the window buttons: they must be as tall as the strip at the top. */
  #botones(): Electron.TitleBarOverlay {
    return {
      color: '#00000000',
      symbolColor: colorSimbolos(),
      height: Math.round(ALTO_CABECERA * this.#escala),
    };
  }
}
