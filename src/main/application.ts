import { execFile } from 'node:child_process';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { app, dialog, net, powerMonitor, shell } from 'electron';
import type { Input } from 'electron';
import { FuenteApple } from '@apple/apple-source';
import { VistaApple } from '@apple/view';
import { rutaDeEnlace } from '@apple/web';
import type { Config } from '@shared/config';
import type { Clave, Traductor } from '@shared/i18n/index';
import { crearTraductor } from '@shared/i18n/index';
import type { DestinoApple, Instantanea, PeticionReproducir } from '@shared/ipc';
import type { Letra } from '@shared/lyrics';
import type { EstadoIntegracion, EstadoWidevine, IdFuente, Pista } from '@shared/types';
import { PAGINAS } from '@shared/types';
import { accionDe, combinacion, esTeclaDeEscritura } from '@shared/shortcuts';
import type { Argumentos } from './arguments';
import { ficheroDeMusica } from './arguments';
import { Sonido } from './audio/sound';
import { BaseDatos } from './database';
import { Biblioteca } from './library/library';
import { decodificar, escribirM3u, leerM3u, nombreDeLista } from './library/m3u';
import { GestorBiblioteca } from './library/manager';
import { carpetaLocales, limpiarCaratulas } from './covers';
import type { Configuracion } from './configuration';
import { plataformaActual } from './platform';
import { EstiloPropio } from './custom-style';
import type { SesionLocal } from './sources/local';
import { FuenteLocal } from './sources/local';
import { PISTAS_SIMULADAS } from './sources/demo-tracks';
import { FuenteSimulada } from './sources/demo';
import { atender, avisar } from './ipc';
import { AspectoSistema } from './linux/appearance';
import { ponerAutoarranque } from './linux/autostart';
import { Escritorio } from './linux/desktop';
import { metodoVisible } from './linux/always-on-top';
import { letraDeArchivo } from './lyrics/file';
import { Letras } from './lyrics/lyrics';
import { ServidorCli } from './cli/server';
import { Extras } from './extras/extras';
import { Secretos } from './extras/secrets';
import { buscarPrograma } from './local/mpv';
import { limitarPermisos, servirProtocolo } from './protocol';
import { compilado } from './resources';
import { crearRegistro } from './log';
import { Reproductor } from './player';
import { rutas } from './paths';
import { Temporizador } from './sleep-timer';
import { VentanaMini } from './windows/mini';
import { VentanaPrincipal } from './windows/main';
import { prepararWidevine } from './widevine';

const registro = crearRegistro('app');

/** Set by `electron.vite.config.ts` when compiling. Empty if not built from git. */
declare const REVISION_KATXI: string;

/** Puts the pieces together. Each one can be read (and tested) separately. */
export class Aplicacion {
  readonly #reproductor: Reproductor;
  #principal: VentanaPrincipal | null = null;
  #apple: VistaApple | null = null;
  #deApple: FuenteApple | null = null;
  readonly #aspecto = new AspectoSistema();
  #escritorio: Escritorio | null = null;
  readonly #db = BaseDatos.abrir(join(rutas.datos, 'katxi.db'));
  readonly #biblioteca = new Biblioteca(this.#db, () => this.#traductor()('listas.favoritas'));
  readonly #gestor: GestorBiblioteca;
  readonly #local: FuenteLocal;
  readonly #sonido: Sonido;
  readonly #extras: Extras;
  readonly #cli: ServidorCli;
  readonly #letras: Letras;
  readonly #estilo = new EstiloPropio(rutas.configuracion);
  readonly #temporizador: Temporizador;
  readonly #mini: VentanaMini;
  #saliendo = false;
  #widevine: Promise<EstadoWidevine> = Promise.resolve('instalando');

  constructor(
    private readonly configuracion: Configuracion,
    private readonly argumentos: Argumentos,
  ) {
    this.#reproductor = new Reproductor(
      configuracion.actual.volumen,
      (ajustes) => configuracion.cambiar(ajustes),
      configuracion.actual,
    );
    this.#gestor = new GestorBiblioteca({
      configuracion,
      biblioteca: this.#biblioteca,
      procesoEscaner: compilado('main', 'scanner.cjs'),
      carpetaCaratulas: carpetaLocales,
    });
    const salida = app.isPackaged ? undefined : process.env['KATXI_MPV_AO'];
    this.#local = new FuenteLocal({
      almacen: this.#biblioteca,
      config: () => configuracion.actual.audio,
      mpv: () => buscarPrograma('mpv'),
      alCambiarFavorita: () => this.#gestor.tocar(),
      ...(salida ? { argumentos: [`--ao=${salida}`] } : {}),
    });
    this.#sonido = new Sonido({
      config: () => configuracion.actual.audio,
      pids: () => [process.pid],
      ponerSalidaLocal: (nombre) => this.#local.ponerSalida(nombre),
      carpeta: rutas.ejecucion,
    });
    this.#letras = new Letras({
      db: this.#db,
      deFuente: (pista) => this.#reproductor.letra(pista),
      local: async (pista) => {
        const ruta = pista.fuente === 'local' ? this.#biblioteca.ruta(pista.id) : null;
        return ruta ? letraDeArchivo(ruta) : null;
      },
      pedir: (url) =>
        net.fetch(url, {
          // LRCLIB asks every program to identify itself.
          headers: { 'User-Agent': `katxi/${app.getVersion()}` },
          signal: AbortSignal.timeout(15_000),
        }),
      base: app.isPackaged ? undefined : process.env['KATXI_URL_LRCLIB'],
    });
    const prueba = (nombre: string): string | undefined => (app.isPackaged ? undefined : process.env[nombre]);
    this.#extras = new Extras({
      configuracion,
      db: this.#db,
      reproductor: this.#reproductor,
      secretos: new Secretos(rutas.datos),
      pedir: (url, opciones) => net.fetch(url, { ...opciones, signal: AbortSignal.timeout(20_000) }),
      version: app.getVersion(),
      carpetaEjecucion: process.env['XDG_RUNTIME_DIR'] ?? '/tmp',
      abrirNavegador: (url) => void shell.openExternal(url),
      demo: this.#demo ? PISTAS_SIMULADAS : undefined,
      bases: { lastfm: prueba('KATXI_URL_LASTFM'), listenbrainz: prueba('KATXI_URL_LISTENBRAINZ') },
    });
    this.#cli = new ServidorCli(rutas.ejecucion, this.#reproductor, {
      mostrar: () => this.#principal?.mostrar(),
      mini: () => this.#mini.alternar(),
      salir: () => app.quit(),
      abrir: (direccion) => this.#abrirDireccion(direccion),
    });
    this.#temporizador = new Temporizador(this.#reproductor, () => {
      execFile('systemctl', ['suspend'], (error) => {
        if (error) registro.error('could not suspend', error);
      });
    });
    this.#mini = new VentanaMini({
      metodo: () => metodoVisible(plataformaActual() === 'wayland', process.env),
      bus: () => this.#escritorio?.bus ?? null,
      siempreVisible: () => configuracion.actual.mini.siempreVisible,
      alNoPoder: () => avisar('mensaje', { tipo: 'aviso', clave: 'mini.noPuede' }),
      alCambiar: (abierto) => avisar('mini', abierto),
    });
  }

  get #demo(): boolean {
    return this.argumentos.simulada || process.env['KATXI_SIMULADA'] === '1';
  }

  async arrancar(): Promise<void> {
    const { XDG_CURRENT_DESKTOP: escritorio = '?', XDG_SESSION_TYPE: sesion = '?' } = process.env;
    registro.info(
      `katxi ${app.getVersion()} ${REVISION_KATXI} · Electron ${process.versions['electron']} · ${escritorio}, ${sesion}`,
    );
    servirProtocolo();
    limitarPermisos();
    this.#aspecto.aplicar(this.configuracion.actual.aspecto);

    this.#widevine = prepararWidevine();
    this.#crearFuentes();
    this.#crearVentana();
    this.#conectarAvisos();
    this.#atenderPeticiones();

    // The battery may die while suspended; when back, the clock has jumped and it must be measured again.
    powerMonitor.on('suspend', () => this.#guardarSesion());
    powerMonitor.on('resume', () => {
      this.#temporizador.revisar();
      this.#apple?.despertar();
      // A moment for the sound to come back.
      setTimeout(() => this.#reproductor.releer(), 1500);
    });
    app.on('before-quit', () => (this.#saliendo = true));
    app.on('will-quit', () => this.#cerrar());
    app.on('window-all-closed', () => app.quit());

    this.#escritorio = this.#crearEscritorio();
    this.#cli.abrir();
    if (this.#usaraApple) this.#apple?.preconectar();
    await this.#principal?.cargar();
    // Each thing at its own pace: the desktop may take a while to answer, and Widevine to download.
    void this.#escritorio.conectar();
    void this.#abrirApple();
    this.#gestor.iniciar();
    this.#extras.iniciar();
    // Files do wait to know where the sound comes out, which takes a moment.
    await this.#sonido.iniciar();
    if (this.argumentos.ficheros.length > 0) await this.#abrirFicheros(this.argumentos.ficheros);
    setTimeout(() => void limpiarCaratulas(), 60_000).unref();
  }

  segundaInstancia(argumentos: Argumentos): void {
    this.#principal?.mostrar();
    if (argumentos.enlace) this.#abrirEnlace(argumentos.enlace);
    if (argumentos.ficheros.length > 0) void this.#abrirFicheros(argumentos.ficheros);
  }

  #crearFuentes(): void {
    if (this.#demo) this.#reproductor.registrar(new FuenteSimulada());

    const pruebas = app.isPackaged ? undefined : process.env['KATXI_URL_APPLE'];
    this.#apple = new VistaApple({
      preload: compilado('preload', 'apple.cjs'),
      config: () => this.configuracion.actual.apple,
      clicAleatorio: () => this.configuracion.actual.listas.clicAleatorio,
      widevine: () => this.#widevine,
      teclas: () =>
        Object.values(this.configuracion.actual.atajos).filter((atajo) => atajo && esTeclaDeEscritura(atajo)),
      recordarRuta: (ultimaRuta) => this.configuracion.cambiar({ apple: { ultimaRuta } }),
      ...(pruebas ? { urlPruebas: pruebas } : {}),
    });
    this.#deApple = new FuenteApple(this.#apple);
    this.#reproductor.registrar(this.#deApple);
    const sesion = this.#db.recuerdo<SesionLocal>('sesion-local');
    if (sesion) this.#local.restaurar(sesion);
    this.#reproductor.registrar(this.#local);
    const deFichero = this.argumentos.ficheros.length > 0;
    this.#reproductor.elegir(
      this.#demo ? 'simulada' : deFichero ? 'local' : this.configuracion.actual.fuentePreferida,
    );
    if (!this.#reproductor.activa) this.#reproductor.elegir('apple');
  }

  #crearVentana(): void {
    this.#principal = new VentanaPrincipal({
      config: this.configuracion.actual,
      oculta: this.argumentos.oculta || this.configuracion.actual.ventana.iniciarOculta,
      alCerrar: () =>
        !this.#saliendo &&
        this.configuracion.actual.ventana.cerrarABandeja &&
        (this.#escritorio?.hayBandeja ?? false),
    });
    if (this.#apple) this.#principal.anadirVista(this.#apple.vista);
  }

  #crearEscritorio(): Escritorio {
    return new Escritorio(
      this.configuracion,
      this.#reproductor,
      this.#aspecto,
      {
        traducir: () => this.#traductor(),
        ordenar: (orden) => this.#reproductor.ejecutar(orden),
        mostrar: () => this.#principal?.mostrar(),
        alternarVentana: () => this.#principal?.alternar(),
        ventanaDelante: () => (this.#principal?.ventana.isFocused() ?? false) || this.#mini.enFoco,
        abrir: (direccion) => void this.#abrirDireccion(direccion),
        buscar: (fuente, texto) => {
          // KRunner only asks Apple if "katxi" is typed first: that means it is wanted.
          if (fuente === 'apple') this.#prepararApple();
          return this.#reproductor.buscar(fuente, texto);
        },
        abrirResultado: (resultado, modo) => this.#reproductor.abrir(resultado, modo),
        salir: () => app.quit(),
      },
      plataformaActual() === 'wayland',
    );
  }

  async #abrirApple(): Promise<void> {
    if (this.#usaraApple) await this.#apple?.cargar(this.argumentos.enlace ?? undefined);
  }

  get #usaraApple(): boolean {
    if (this.argumentos.enlace) return true;
    return !this.argumentos.simulada && this.#reproductor.activa?.id === 'apple';
  }

  /** Shows an Apple Music page. It does not change source: looking should not stop your music. */
  #abrirEnlace(ruta: string): void {
    this.#apple?.abrirRuta(ruta);
    avisar('navegar', 'apple');
  }

  /** An Apple Music link or a music file, whether it comes from MPRIS or from the terminal. */
  #abrirDireccion(direccion: string): boolean {
    const ruta = rutaDeEnlace(direccion);
    const fichero = ficheroDeMusica(direccion);
    if (ruta) this.#abrirEnlace(ruta);
    else if (fichero) void this.#abrirFicheros([fichero]);
    return ruta !== null || fichero !== null;
  }

  /** Plays files and folders from the disk, whether or not they are in the library. */
  async #abrirFicheros(direcciones: readonly string[]): Promise<void> {
    // It is only loaded here: reading tags is the scanner's job, and that lives in another process.
    const { leerSuelta, musicaDe } = await import('./library/scanner');
    const rutasMusica: string[] = [];
    for (const direccion of direcciones) {
      const carpeta = await stat(direccion).then(
        (datos) => datos.isDirectory(),
        () => false,
      );
      if (carpeta) {
        const halladas = await musicaDe(direccion);
        if (halladas.length === 0) this.#avisarFichero('local.carpetaVacia', direccion);
        rutasMusica.push(...halladas);
      } else if (/\.m3u8?$/i.test(direccion)) {
        const datos = await readFile(direccion).catch(() => null);
        if (datos) rutasMusica.push(...leerM3u(decodificar(datos), direccion));
        else this.#avisarFichero('local.noSuena', direccion);
      } else rutasMusica.push(direccion);
    }

    const leer = async (ruta: string): Promise<Pista | null> => {
      const conocida = this.#biblioteca.porRuta(ruta);
      if (conocida) return conocida;
      const fila = await leerSuelta(ruta, carpetaLocales).catch(() => null);
      if (fila) return this.#biblioteca.prestar(fila);
      this.#avisarFichero('local.noSuena', ruta);
      return null;
    };
    // A folder can hold thousands: it plays as soon as there are a few and the rest is added along the way.
    let propias: Set<string> | null = null;
    for (let i = 0; i < rutasMusica.length;) {
      const tanda = rutasMusica.slice(i, i + (propias ? 100 : 10));
      i += tanda.length;
      const pistas = (await Promise.all(tanda.map(leer))).filter((pista) => pista !== null);
      if (pistas.length === 0) continue;
      if (!propias) {
        this.#elegirFuente('local');
        this.#local.poner(pistas, 0, 'reproducir', false);
        propias = new Set(this.#local.cola.elementos.map((e) => e.idCola));
        avisar('navegar', 'reproduciendo');
        continue;
      }
      // While reading, something else was played: what is left no longer matters.
      const ids = propias;
      if (!this.#local.cola.elementos.some((e) => ids.has(e.idCola))) return;
      this.#local.poner(pistas, 0, 'final');
    }
  }

  #avisarFichero(clave: Clave, ruta: string): void {
    avisar('mensaje', { tipo: 'error', clave, datos: { titulo: basename(ruta) } });
  }

  #elegirFuente(id: IdFuente): void {
    this.#reproductor.elegir(id);
    if (id === 'apple') this.#prepararApple();
  }

  #prepararApple(): void {
    if (this.#apple && !this.#apple.cargada) void this.#apple.cargar();
  }

  #conectarAvisos(): void {
    this.#reproductor.al('estado', (estado) => avisar('estado', estado));
    this.#reproductor.al('cola', (cola) => avisar('cola', cola));
    // On reopening it starts with the last thing heard, however it was chosen.
    this.#reproductor.al('fuente', (id) => {
      if (id !== 'simulada') this.configuracion.cambiar({ fuentePreferida: id });
    });
    this.#reproductor.al('mensaje', (mensaje) => avisar('mensaje', mensaje));
    this.#temporizador.al('cambio', (estado) => avisar('temporizador', estado));
    this.#estilo.al('cambio', () => avisar('css', this.#css()));
    this.#estilo.vigilar();
    this.#extras.al('cambio', (estado) => avisar('extras', estado));
    this.#extras.al('mensaje', (mensaje) => avisar('mensaje', mensaje));
    this.#sonido.al('cambio', (estado) => avisar('sonido', estado));
    this.#gestor.al('cambio', (estado) => {
      avisar('biblioteca', estado);
      this.#local.revisarFavorita();
    });
    // On every song, and not only on quitting: a power cut must not lose the queue.
    this.#local.al('cola', () => this.#guardarSesion());
    // And on pausing: with a long record you want to return to the minute where you left it.
    let enPausa = true;
    this.#local.al('estado', ({ estado }) => {
      if (estado === 'pausado' && !enPausa) this.#guardarSesion();
      enPausa = estado === 'pausado';
    });
    this.#apple?.contenido.on('before-input-event', (evento, tecla) => {
      if (this.#atajoEnApple(tecla)) evento.preventDefault();
    });
    this.#apple?.al('estado', (estado) => avisar('apple', estado));
    this.#apple?.al('mensaje', (mensaje) => {
      if (mensaje.tipo !== 'atajo') return;
      const accion = accionDe(this.configuracion.actual.atajos, mensaje.atajo);
      // Holding down only makes sense for those that move little by little.
      if (accion && (!mensaje.repite || /volumen|adelantar|retroceder/.test(accion))) avisar('atajo', accion);
    });
    this.#aspecto.al('cambio', (aspecto) => avisar('aspecto', aspecto));
    this.configuracion.al('cambio', ({ actual, anterior }) => {
      avisar('config', actual);
      if (actual.aspecto !== anterior.aspecto) this.#aspecto.aplicar(actual.aspecto);
      const deApple = ['apple', 'atajos', 'listas'] as const;
      if (deApple.some((grupo) => actual[grupo] !== anterior[grupo])) this.#apple?.aplicarOpciones();
      if (actual.extras !== anterior.extras) this.#extras.alCambiarConfig(actual.extras, anterior.extras);
      if (actual.audio !== anterior.audio) this.#cambiarAudio(actual.audio, anterior.audio);
      if (actual.aspecto.cssPropio !== anterior.aspecto.cssPropio) avisar('css', this.#css());
      if (actual.mini.siempreVisible !== anterior.mini.siempreVisible)
        void this.#mini.aplicarSiempreVisible();
      if (actual.aspecto.escala !== anterior.aspecto.escala) this.#aplicarEscala();
    });
    this.#principal?.ventana.webContents.on('did-finish-load', () => this.#aplicarEscala());
  }

  #cambiarAudio(actual: Config['audio'], anterior: Config['audio']): void {
    this.#local.aplicarAudio();
    const enciende = actual.ecualizador.activo !== anterior.ecualizador.activo;
    if (enciende || actual.salida !== anterior.salida) void this.#sonido.aplicar();
    else if (actual.ecualizador.ganancias !== anterior.ecualizador.ganancias) this.#sonido.ajustarGanancias();
  }

  /** With the focus on the page, shortcuts with Ctrl, Alt or F1-F12 are still katxi's. */
  #atajoEnApple(tecla: Input): boolean {
    if (tecla.type !== 'keyDown') return false;
    const { atajos } = this.configuracion.actual;
    const accion = accionDe(
      atajos,
      combinacion({
        codigo: tecla.code,
        ctrl: tecla.control,
        alt: tecla.alt,
        mayus: tecla.shift,
        meta: tecla.meta,
      }),
    );
    if (!accion || esTeclaDeEscritura(atajos[accion])) return false;
    // The search needs the keyboard, and the focus is in another view.
    this.#principal?.ventana.webContents.focus();
    avisar('atajo', accion);
    return true;
  }

  #css(): string {
    return this.configuracion.actual.aspecto.cssPropio ? this.#estilo.leer() : '';
  }

  #aplicarEscala(): void {
    const { escala } = this.configuracion.actual.aspecto;
    this.#principal?.escalar(escala);
    this.#apple?.contenido.setZoomFactor(escala);
  }

  #atenderPeticiones(): void {
    atender({
      'instantanea:leer': () => this.#instantanea(),
      orden: (orden) => this.#reproductor.ejecutar(orden),
      'fuente:elegir': (id) => this.#elegirFuente(id),
      'config:cambiar': (cambio) => this.configuracion.cambiar(cambio),
      'sistema:reiniciar': () => this.#reiniciar(),
      'sistema:leer': () => this.#integracion(),
      'sistema:autoarranque': (activo) => {
        ponerAutoarranque(activo);
        return this.#integracion();
      },
      'sistema:atajos-globales': async (atajosGlobales) => {
        this.configuracion.cambiar({ sistema: { atajosGlobales } });
        await this.#escritorio?.ponerAtajosGlobales(atajosGlobales);
        return this.#integracion();
      },
      'apple:colocar': ({ visible, rectangulo, radio }) => {
        const sitio = this.#principal?.ajustar(rectangulo);
        if (!sitio || !this.#apple) return;
        if (visible && !this.#apple.cargada) void this.#apple.cargar();
        this.#apple.colocar(visible, sitio, radio * this.configuracion.actual.aspecto.escala);
      },
      'apple:cargar': () => this.#prepararApple(),
      'apple:ver': (que) => this.#verEnApple(que),
      'apple:listas': async () => (await this.#deApple?.listas()) ?? null,
      'apple:a-lista': async ({ id, destino }) => (await this.#deApple?.anadirALista(id, destino)) ?? false,
      'apple:autoplay': (activo) => this.#deApple?.ponerAutoplay(activo),
      'apple:navegar': (destino) => this.#navegarApple(destino),
      'apple:congelar': async () => (await this.#apple?.capturar()) ?? null,
      'apple:colores': (colores) => this.#apple?.ponerColores(colores),
      'ventana:accion': (accion) => this.#accionVentana(accion),
      'ventana:mostrar': (destino) => {
        this.#principal?.mostrar();
        if (destino) avisar('navegar', destino);
      },
      'mini:alternar': () => this.#mini.alternar(),
      'letras:leer': ({ otraVez }) => this.#leerLetra(otraVez),
      'letras:desfase': ({ clave, ms }) => this.#letras.ponerDesfase(clave, ms),
      'temporizador:poner': (peticion) => this.#temporizador.poner(peticion),
      buscar: ({ fuente, texto }) => this.#reproductor.buscar(fuente, texto),
      abrir: ({ resultado, modo }) => {
        // An artist does not play: their page is shown, and whatever is playing goes on.
        if (resultado.fuente === 'apple' && resultado.tipo === 'artista') {
          this.#apple?.abrirArtista(resultado.id);
          avisar('navegar', 'apple');
        } else this.#reproductor.abrir(resultado, modo);
      },
      'enlace:abrir': (enlace) => {
        const ruta = rutaDeEnlace(enlace);
        if (ruta) this.#abrirEnlace(ruta);
        return ruta !== null;
      },
      'extras:abrir-pagina': (pagina) => shell.openExternal(`https://${PAGINAS[pagina]}`),
      'extras:leer': () => this.#extras.estado(),
      'lastfm:conectar': ({ clave, secreto }) => this.#extras.conectarLastfm(clave, secreto),
      'lastfm:completar': () => this.#extras.completarLastfm(),
      'lastfm:desconectar': () => this.#extras.desconectarLastfm(),
      'listenbrainz:conectar': (token) => this.#extras.conectarListenbrainz(token),
      'listenbrainz:desconectar': () => this.#extras.desconectarListenbrainz(),
      'estadisticas:leer': (periodo) => this.#extras.historial.leer(periodo),
      'estadisticas:borrar': () => this.#extras.historial.borrar(),
      'sonido:leer': () => this.#sonido.estado(),
      'archivos:abrir': async (direcciones) => {
        const ficheros = direcciones.map((d) => ficheroDeMusica(d)).filter((ruta) => ruta !== null);
        const [primera] = direcciones;
        if (ficheros.length === 0 && primera) this.#avisarFichero('local.noEsMusica', primera);
        await this.#abrirFicheros(ficheros);
      },
      'biblioteca:estado': () => this.#gestor.estado(),
      'biblioteca:anadir-carpeta': (cual) =>
        cual === 'sugerida' ? this.#gestor.anadirSugerida() : this.#elegirCarpeta(),
      'biblioteca:quitar-carpeta': (ruta) => this.#gestor.quitar(ruta),
      'biblioteca:escanear': () => this.#gestor.escanear(),
      'biblioteca:albumes': (ambito) => this.#biblioteca.albumes(ambito),
      'biblioteca:artistas': () => this.#biblioteca.artistas(),
      'biblioteca:generos': () => this.#biblioteca.generos(),
      'biblioteca:canciones': ({ ambito, orden }) => this.#biblioteca.canciones(ambito, orden),
      'biblioteca:filtrar': (texto) => this.#biblioteca.filtrar(texto),
      'biblioteca:reproducir': (peticion) => this.#reproducirLocal(peticion),
      'listas:leer': () => this.#biblioteca.listas(),
      'listas:crear': ({ nombre, pistas }) => {
        const id = this.#biblioteca.crearLista(nombre);
        this.#biblioteca.anadirALista(id, pistas);
        this.#gestor.tocar();
        return id;
      },
      'listas:renombrar': ({ id, nombre }) => {
        this.#biblioteca.renombrarLista(id, nombre);
        this.#gestor.tocar();
      },
      'listas:importar': () => this.#importarListas(),
      'listas:exportar': (id) => this.#exportarLista(id),
      'listas:borrar': (id) => {
        this.#biblioteca.borrarLista(id);
        this.#gestor.tocar();
      },
      'listas:anadir': ({ id, pistas }) => {
        this.#biblioteca.anadirALista(id, pistas);
        this.#gestor.tocar();
      },
      'listas:ordenar': ({ id, pistas }) => {
        this.#biblioteca.ordenarLista(id, pistas);
        this.#gestor.tocar();
      },
      'css:abrir': async () => {
        await shell.openPath(this.#estilo.crearSiFalta());
      },
    });
  }

  async #elegirCarpeta(): Promise<void> {
    const ventana = this.#principal?.ventana;
    if (!ventana) return;
    const { filePaths } = await dialog.showOpenDialog(ventana, {
      title: this.#traductor()('local.elegirCarpeta'),
      properties: ['openDirectory', 'multiSelections'],
    });
    for (const ruta of filePaths) this.#gestor.anadir(ruta);
  }

  async #importarListas(): Promise<void> {
    const ventana = this.#principal?.ventana;
    if (!ventana) return;
    const { filePaths } = await dialog.showOpenDialog(ventana, {
      title: this.#traductor()('listas.importar'),
      filters: [{ name: 'M3U', extensions: ['m3u', 'm3u8'] }],
      properties: ['openFile', 'multiSelections'],
    });
    for (const fichero of filePaths) {
      const nombre = nombreDeLista(fichero).slice(0, 200);
      const rutasLista = leerM3u(decodificar(await readFile(fichero)), fichero);
      const n = this.#biblioteca.importarLista(nombre, rutasLista);
      const faltan = rutasLista.length - n;
      const clave =
        n === 0 ? 'listas.importada.nada' : faltan > 0 ? 'listas.importada.parte' : 'listas.importada';
      avisar('mensaje', {
        tipo: faltan > 0 || n === 0 ? 'aviso' : 'info',
        clave,
        datos: { nombre, n, faltan },
      });
    }
    this.#gestor.tocar();
  }

  async #exportarLista(id: number): Promise<void> {
    const ventana = this.#principal?.ventana;
    const lista = this.#biblioteca.listas().find((l) => l.id === id);
    if (!ventana || !lista) return;
    const { filePath } = await dialog.showSaveDialog(ventana, {
      title: this.#traductor()('listas.exportar'),
      defaultPath: `${lista.nombre.replaceAll('/', '-')}.m3u8`,
      filters: [{ name: 'M3U', extensions: ['m3u8'] }],
    });
    if (!filePath) return;
    try {
      await writeFile(filePath, escribirM3u(this.#biblioteca.entradasDeLista(id), filePath));
      avisar('mensaje', { tipo: 'info', clave: 'listas.exportada', datos: { nombre: lista.nombre } });
    } catch (error) {
      registro.error('could not save the playlist', error);
      avisar('mensaje', { tipo: 'error', clave: 'listas.exportada.error' });
    }
  }

  #reproducirLocal({ que, desde, modo, aleatorio: pedido }: PeticionReproducir): void {
    // With `desde`, someone has clicked a song in a playlist.
    const alPulsar = desde && this.configuracion.actual.listas.clicAleatorio ? true : undefined;
    const aleatorio = pedido ?? alPulsar;
    const pistas = que.tipo === 'ids' ? this.#biblioteca.pistas(que.ids) : this.#biblioteca.canciones(que);
    // When shuffling without choosing one, it starts with any and not always with the first.
    const barajada = aleatorio ?? this.#reproductor.estado.aleatorio;
    const azar = barajada && !desde ? Math.floor(Math.random() * pistas.length) : 0;
    const inicio = desde ? pistas.findIndex((p) => p.id === desde) : azar;
    if (modo === 'reproducir') this.#elegirFuente('local');
    this.#local.poner(pistas, Math.max(0, inicio), modo, aleatorio);
  }

  #guardarSesion(): void {
    this.#db.recordar('sesion-local', this.#local.sesion());
  }

  async #leerLetra(otraVez: boolean): Promise<Letra | null> {
    const { pista } = this.#reproductor.estado;
    if (!pista) return null;
    const { buscarEnInternet, origen } = this.configuracion.actual.letras;
    return this.#letras.de(pista, { conInternet: buscarEnInternet, preferida: origen, otraVez });
  }

  #verEnApple(que: 'album' | 'artista' | { lista: string }): void {
    if (typeof que === 'object') return this.#abrirEnlace(`/library/playlist/${que.lista}`);
    const { pista } = this.#reproductor.estado;
    if (pista?.fuente !== 'apple') return;
    // The page does not say which one is the artist's: it is looked up by name.
    if (que === 'artista') this.#apple?.buscarEnWeb(pista.artista);
    else if (pista.url) this.#apple?.abrirRuta(rutaDeEnlace(pista.url) ?? '');
    avisar('navegar', 'apple');
  }

  #navegarApple(destino: DestinoApple): void {
    const apple = this.#apple;
    if (!apple) return;
    const historial = apple.contenido.navigationHistory;
    if (destino === 'atras') historial.goBack();
    else if (destino === 'adelante') historial.goForward();
    else if (destino === 'recargar') apple.recargar();
    else if (destino === 'iniciar-sesion') apple.mandar({ tipo: 'iniciar-sesion' });
    else apple.irA(destino);
  }

  #reiniciar(): void {
    // Electron sets this variable in its own environment, and when inherited it prevents startup.
    delete process.env['CHROME_DESKTOP'];
    const appimage = process.env['APPIMAGE'];
    app.relaunch(appimage ? { execPath: appimage, args: process.argv.slice(1) } : {});
    app.quit();
  }

  #accionVentana(accion: 'minimizar' | 'maximizar' | 'cerrar'): void {
    const ventana = this.#principal?.ventana;
    if (!ventana) return;
    if (accion === 'minimizar') ventana.minimize();
    else if (accion === 'cerrar') ventana.close();
    else if (ventana.isMaximized()) ventana.unmaximize();
    else ventana.maximize();
  }

  #integracion(): Promise<EstadoIntegracion> {
    if (!this.#escritorio) throw new Error('The desktop is not connected yet');
    return this.#escritorio.estado();
  }

  #idioma(): string {
    const { idioma } = this.configuracion.actual;
    return idioma === 'sistema' ? (app.getPreferredSystemLanguages()[0] ?? 'en') : idioma;
  }

  #traductor(): Traductor {
    return crearTraductor(this.#idioma());
  }

  #estadoApple(): Instantanea['apple'] {
    if (!this.#apple) throw new Error('The Apple view does not exist yet');
    return this.#apple.estado;
  }

  #instantanea(): Instantanea {
    return {
      estado: this.#reproductor.estado,
      cola: this.#reproductor.cola,
      config: this.configuracion.actual,
      aspecto: this.#aspecto.actual,
      apple: this.#estadoApple(),
      fuentes: this.#reproductor.fuentes,
      idioma: app.getPreferredSystemLanguages()[0] ?? 'en',
      version: app.getVersion(),
      temporizador: this.#temporizador.estado,
      mini: this.#mini.abierta,
      css: this.#css(),
    };
  }

  #cerrar(): void {
    this.configuracion.guardar();
    this.#escritorio?.cerrar();
    this.#temporizador.cerrar();
    this.#estilo.cerrar();
    this.#gestor.cerrar();
    this.#cli.cerrar();
    this.#extras.cerrar();
    this.#sonido.cerrar();
    this.#guardarSesion();
    this.#reproductor.cerrar();
    this.#apple?.cerrar();
    this.#db.cerrar();
  }
}
