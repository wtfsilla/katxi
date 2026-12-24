import { WebContentsView, ipcMain, nativeTheme, session, shell } from 'electron';
import type { IpcMainEvent, Rectangle, Session, WebContents } from 'electron';
import type { Config } from '@shared/config';
import type { EstadoApple, EstadoWidevine } from '@shared/types';
import { Emisor } from '@main/emitter';
import { crearRegistro, sinParametros } from '@main/log';
import { CANAL_MENSAJE, CANAL_ORDEN } from './channels';
import { esquemaMensajeApple } from './messages';
import type { OrdenApple } from './messages';
import type { z } from 'zod';
import {
  CONEXIONES,
  CSS_BASE,
  CSS_SIN_BARRA,
  ORIGEN,
  PARTICION,
  RUTAS,
  cssTema,
  emergentePermitida,
  esPaginaMusica,
  navegacionPermitida,
  paisDe,
  rutaDeEnlace,
} from './web';
import type { ColoresWeb } from './web';

const registro = crearRegistro('apple');
/** Waits between retries if the page does not load. The last one repeats. */
const ESPERAS_REINTENTO_S = [3, 10, 30, 60, 120, 300];

export type MensajeRecibido = z.output<typeof esquemaMensajeApple>;

interface Eventos {
  mensaje: MensajeRecibido;
  estado: EstadoApple;
  /** The page loaded again: what was playing no longer is. */
  reinicio: undefined;
}

export interface OpcionesVista {
  preload: string;
  config: () => Config['apple'];
  /** Clicking a song shuffles its playlist. */
  clicAleatorio: () => boolean;
  recordarRuta: (ruta: string) => void;
  /** katxi shortcuts that the page would receive like any other key. */
  teclas: () => string[];
  /**
   * Finishes when Widevine is installed (or has failed). A page loaded earlier does not detect it, and would
   * only give 30-second previews.
   */
  widevine: () => Promise<EstadoWidevine>;
  /** For tests only: a fake page instead of Apple's. */
  urlPruebas?: string;
}

const ESTADO_INICIAL: EstadoApple = {
  cargada: false,
  gancho: 'cargando',
  comprobaciones: [],
  versionMusicKit: null,
  sesionIniciada: false,
  soloMuestras: true,
  kbps: null,
  tienda: null,
  autoplay: null,
  widevine: 'instalando',
  puedeAtras: false,
  puedeAdelante: false,
  url: null,
  errorCarga: null,
};

/** Apple blocks browsers that announce themselves as Electron. */
export function agenteChrome(version = process.versions['chrome'] ?? '150'): string {
  const mayor = version.split('.')[0];
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${mayor}.0.0.0 Safari/537.36`;
}

/** The Apple Music website in its own view, with its own session and no access to anything else. */
export class VistaApple extends Emisor<Eventos> {
  readonly vista: WebContentsView;
  #estado: EstadoApple = ESTADO_INICIAL;
  readonly #claveCss = new Map<string, string>();
  #turnoCss: Promise<void> = Promise.resolve();
  /** Counts the pages loaded, so that the styles of one are not mistaken for another's. */
  #documento = 0;
  #turnoCarga = 0;
  #colores: ColoresWeb | null = null;
  readonly #alMensaje: (evento: IpcMainEvent, dato: unknown) => void;
  /** The page that could not be loaded, for as long as it cannot. */
  #fallida: string | null = null;
  #intentos = 0;
  #reintento: NodeJS.Timeout | null = null;
  /** It has already been reloaded once because the player was missing. */
  #recargada = false;

  constructor(private readonly opciones: OpcionesVista) {
    super();
    this.vista = new WebContentsView({
      webPreferences: {
        session: this.#prepararSesion(),
        preload: opciones.preload,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        // It downloads dictionaries from Google and takes up memory: there is nothing to spell-check here.
        spellcheck: false,
        ...(opciones.urlPruebas ? { additionalArguments: ['--katxi-pruebas'] } : {}),
      },
    });
    this.vista.setVisible(false);
    this.#alMensaje = (evento, dato) => {
      if (evento.sender !== this.contenido || evento.senderFrame !== this.contenido.mainFrame) return;
      this.#recibir(dato);
    };
    ipcMain.on(CANAL_MENSAJE, this.#alMensaje);
    this.#escucharPagina();
    nativeTheme.on('updated', this.#pintarFondo);
    this.#pintarFondo();
  }

  get contenido(): WebContents {
    return this.vista.webContents;
  }

  get estado(): EstadoApple {
    return this.#estado;
  }

  get soltarEnPausa(): boolean {
    return this.opciones.config().soltarEnPausa;
  }

  get cargada(): boolean {
    return this.#estado.cargada;
  }

  /** Opens the connection while katxi finishes starting. */
  preconectar(): void {
    if (this.opciones.urlPruebas) return;
    for (const url of CONEXIONES) this.contenido.session.preconnect({ url, numSockets: 1 });
  }

  /** Loads the page the first time it is needed. */
  async cargar(ruta?: string): Promise<void> {
    const turno = ++this.#turnoCarga;
    this.#dejarDeReintentar();
    const url = this.opciones.urlPruebas ?? `${ORIGEN}${ruta ?? this.#rutaInicial()}`;
    this.#cambiar({ cargada: true, gancho: 'cargando', errorCarga: null });
    this.#cambiar({ widevine: await this.opciones.widevine() });
    // While it was being installed another page may have been requested, or katxi closed.
    if (turno !== this.#turnoCarga || this.contenido.isDestroyed()) return;
    // The failure is reported in `did-fail-load`; this only avoids an unhandled promise.
    await this.contenido.loadURL(url).catch(() => {});
  }

  colocar(visible: boolean, sitio: Rectangle, radio: number): void {
    this.vista.setBounds(sitio);
    this.vista.setBorderRadius(Math.round(radio));
    this.vista.setVisible(visible);
  }

  mandar(orden: OrdenApple): void {
    if (this.cargada && !this.contenido.isDestroyed()) this.contenido.send(CANAL_ORDEN, orden);
  }

  /** Goes to a section. If the page is alive it navigates inside, without cutting the music. */
  irA(seccion: keyof typeof RUTAS): void {
    this.abrirRuta(`/${this.tienda()}/${RUTAS[seccion]}`);
  }

  abrirArtista(id: string): void {
    this.abrirRuta(`/${this.tienda()}/artist/${encodeURIComponent(id)}`);
  }

  buscarEnWeb(texto: string): void {
    this.abrirRuta(`/${this.tienda()}/${RUTAS.buscar}?term=${encodeURIComponent(texto)}`);
  }

  abrirRuta(ruta: string): void {
    if (this.cargada && this.#estado.gancho === 'conectado') this.mandar({ tipo: 'navegar', ruta });
    else void this.cargar(ruta);
  }

  recargar(): void {
    if (this.contenido.getURL() && this.#estado.errorCarga === null) this.contenido.reload();
    else void this.cargar((this.#fallida && rutaDeEnlace(this.#fallida)) ?? undefined);
  }

  /** After waking the computer, the network takes a moment: it starts over with the short waits. */
  despertar(): void {
    if (this.#fallida === null) return;
    this.#intentos = 0;
    this.#programarReintento();
  }

  /**
   * When starting with the system there may be no wifi yet. The "network is up" notice cannot be trusted:
   * with Docker or a VPN there is always one, and other times it comes before the internet responds.
   */
  #programarReintento(): void {
    if (this.#reintento) clearTimeout(this.#reintento);
    const espera = ESPERAS_REINTENTO_S[Math.min(this.#intentos, ESPERAS_REINTENTO_S.length - 1)] ?? 300;
    this.#intentos += 1;
    this.#reintento = setTimeout(() => {
      this.#reintento = null;
      // Without going through `cargar`: if it fails again, the screen does not flicker.
      if (this.#fallida) void this.contenido.loadURL(this.#fallida).catch(() => {});
    }, espera * 1000);
  }

  #dejarDeReintentar(): void {
    if (this.#reintento) clearTimeout(this.#reintento);
    this.#reintento = null;
  }

  tienda(): string {
    return this.opciones.config().tienda || this.#estado.tienda || paisDe(process.env) || 'es';
  }

  /** Picture of the page, to leave in the background while a menu covers it. */
  async capturar(): Promise<string | null> {
    if (!this.vista.getVisible()) return null;
    // It fails if the page happens to be reloading or resizing. Without a picture the background shows, which
    // is better than a covered menu.
    const imagen = await this.contenido.capturePage().catch(() => null);
    return !imagen || imagen.isEmpty()
      ? null
      : `data:image/jpeg;base64,${imagen.toJPEG(82).toString('base64')}`;
  }

  /** Sets, changes or removes (with `null`) a named style sheet. */
  estilo(nombre: string, css: string | null): Promise<void> {
    // In line: two changes in a row to the same style must not leave the old one in place.
    this.#turnoCss = this.#turnoCss.then(async () => {
      const documento = this.#documento;
      const anterior = this.#claveCss.get(nombre);
      this.#claveCss.delete(nombre);
      if (css !== null && this.cargada && !this.contenido.isDestroyed()) {
        const clave = await this.contenido.insertCSS(css);
        // If the page changed in between, that sheet no longer exists.
        if (documento === this.#documento) this.#claveCss.set(nombre, clave);
      }
      if (anterior && documento === this.#documento) await this.contenido.removeInsertedCSS(anterior);
    });
    this.#turnoCss = this.#turnoCss.catch(() => {});
    return this.#turnoCss;
  }

  aplicarOpciones(): void {
    const ocultar = this.opciones.config().ocultarBarraReproduccion && this.#estado.gancho === 'conectado';
    void this.estilo('barra', ocultar ? CSS_SIN_BARRA : null);
    this.mandar({
      tipo: 'opciones',
      unClic: this.opciones.config().unClic,
      clicAleatorio: this.opciones.clicAleatorio(),
      teclas: this.opciones.teclas(),
    });
    this.#aplicarTema();
  }

  ponerColores(colores: ColoresWeb): void {
    this.#colores = colores;
    this.#aplicarTema();
  }

  #aplicarTema(): void {
    const css = this.#colores && this.opciones.config().integrarTema ? cssTema(this.#colores) : null;
    void this.estilo('tema', css);
  }

  async cerrarSesion(): Promise<void> {
    await this.contenido.session.clearStorageData();
    await this.cargar();
  }

  cerrar(): void {
    ipcMain.off(CANAL_MENSAJE, this.#alMensaje);
    nativeTheme.off('updated', this.#pintarFondo);
    this.#dejarDeReintentar();
    if (!this.contenido.isDestroyed()) this.contenido.close();
  }

  readonly #pintarFondo = (): void => {
    this.vista.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1f1f1f' : '#ffffff');
  };

  #rutaInicial(): string {
    const { paginaInicio, ultimaRuta } = this.opciones.config();
    if (paginaInicio === 'ultima') return ultimaRuta || `/${this.tienda()}/${RUTAS.novedades}`;
    return `/${this.tienda()}/${RUTAS[paginaInicio]}`;
  }

  #prepararSesion(): Session {
    const sesion = session.fromPartition(PARTICION);
    sesion.setUserAgent(agenteChrome());
    // The bare minimum: full-screen video, copying links and the protected content module.
    const permisos = new Set(['fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem']);
    sesion.setPermissionRequestHandler((_contenido, permiso, responder) => responder(permisos.has(permiso)));
    sesion.setPermissionCheckHandler((_contenido, permiso) => permisos.has(permiso));
    return sesion;
  }

  #escucharPagina(): void {
    const contenido = this.contenido;

    contenido.on('will-navigate', (evento) => {
      if (this.opciones.urlPruebas || navegacionPermitida(evento.url)) return;
      evento.preventDefault();
      abrirFuera(evento.url);
    });
    contenido.setWindowOpenHandler(({ url }) => {
      if (emergentePermitida(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 720,
            autoHideMenuBar: true,
            webPreferences: {
              contextIsolation: true,
              sandbox: true,
              nodeIntegration: false,
              spellcheck: false,
            },
          },
        };
      }
      const ruta = rutaDeEnlace(url);
      if (ruta) this.abrirRuta(ruta);
      else abrirFuera(url);
      return { action: 'deny' };
    });
    // Whatever the sign-in window opens, such as Apple's help: to the browser if it is not part of the
    // process.
    contenido.on('did-create-window', (hija) => {
      hija.webContents.setWindowOpenHandler(({ url }) => {
        if (emergentePermitida(url)) return { action: 'allow' };
        abrirFuera(url);
        return { action: 'deny' };
      });
    });
    // The page asks for confirmation when closing while playing; Electron does not show the dialog and it
    // would hang.
    contenido.on('will-prevent-unload', (evento) => evento.preventDefault());

    contenido.on('did-navigate', () => {
      this.#dejarDeReintentar();
      this.#fallida = null;
      this.#intentos = 0;
      this.#documento += 1;
      this.#claveCss.clear();
      this.emitir('reinicio', undefined);
      this.#cambiar({ gancho: 'cargando', comprobaciones: [], errorCarga: null, ...this.#navegacion() });
    });
    contenido.on('did-navigate-in-page', (_evento, url, principal) => {
      if (!principal) return;
      this.#cambiar(this.#navegacion());
      if (esPaginaMusica(url)) {
        const { pathname, search } = new URL(url);
        this.opciones.recordarRuta(`${pathname}${search}`.slice(0, 500));
      }
    });
    contenido.on('dom-ready', () => {
      void this.estilo('base', CSS_BASE);
      this.#aplicarTema();
    });
    contenido.on('did-fail-load', (_evento, codigo, descripcion, url, principal) => {
      // -3 is "aborted": it happens when navigating quickly and is not an error.
      if (!principal || codigo === -3) return;
      if (this.#intentos === 0) registro.aviso(`could not load ${sinParametros(url)}: ${descripcion}`);
      this.#cambiar({ gancho: 'sin-conexion', errorCarga: descripcion });
      this.#fallida = url;
      this.#programarReintento();
    });
    contenido.on('render-process-gone', (_evento, detalles) => {
      registro.error(`the Apple page closed by itself: ${detalles.reason}`);
      this.emitir('reinicio', undefined);
      this.#cambiar({ gancho: 'sin-conexion', errorCarga: detalles.reason });
    });
  }

  #navegacion(): Pick<EstadoApple, 'puedeAtras' | 'puedeAdelante' | 'url'> {
    const historial = this.contenido.navigationHistory;
    return {
      puedeAtras: historial.canGoBack(),
      puedeAdelante: historial.canGoForward(),
      url: sinParametros(this.contenido.getURL()),
    };
  }

  #recibir(dato: unknown): void {
    const leido = esquemaMensajeApple.safeParse(dato);
    if (!leido.success) {
      registro.aviso('message from the page discarded', leido.error.issues[0]?.path.join('.'));
      return;
    }
    const mensaje = leido.data;
    if (mensaje.tipo === 'comprobado') {
      const rotas = mensaje.comprobaciones.filter((c) => !c.correcta);
      const degradado = rotas.some((c) => c.critica);
      if (mensaje.version === null && !this.#recargada) {
        // The page arrived but its player did not: usually a connection cut halfway, not a change by Apple.
        registro.aviso('the Apple player is missing: reloading the page once');
        this.#recargada = true;
        this.contenido.reload();
        return;
      }
      if (!degradado) this.#recargada = false;
      if (rotas.length > 0) registro.aviso(`failed checks: ${rotas.map((c) => c.id).join(', ')}`);
      registro.info(`MusicKit ${mensaje.version ?? '?'}: ${degradado ? 'degradado' : 'conectado'}`);
      this.#cambiar({
        gancho: degradado ? 'degradado' : 'conectado',
        versionMusicKit: mensaje.version,
        comprobaciones: mensaje.comprobaciones.map(({ detalle, ...c }) => (detalle ? { ...c, detalle } : c)),
      });
      this.aplicarOpciones();
    } else if (mensaje.tipo === 'sesion') {
      // Chromium takes up to half a minute to write cookies: a power cut would lose the session.
      if (mensaje.iniciada && !this.#estado.sesionIniciada) void this.contenido.session.cookies.flushStore();
      this.#cambiar({
        sesionIniciada: mensaje.iniciada,
        soloMuestras: mensaje.soloMuestras,
        kbps: mensaje.kbps,
        tienda: mensaje.tienda,
        autoplay: mensaje.autoplay,
      });
    }
    this.emitir('mensaje', mensaje);
  }

  #cambiar(cambio: Partial<EstadoApple>): void {
    this.#estado = { ...this.#estado, ...cambio };
    this.emitir('estado', this.#estado);
  }
}

/** Opens a link in the system browser, only if it is a website. */
export function abrirFuera(url: string): void {
  try {
    const partes = new URL(url);
    if (partes.protocol !== 'https:' && partes.protocol !== 'http:') return;
    void shell.openExternal(partes.href);
  } catch {
    registro.aviso('invalid external link');
  }
}
