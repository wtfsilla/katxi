import type { MensajeApple, OrdenApple, PistaApple } from './messages';

/** The part of MusicKit that katxi uses, just as the page exposes it. */
export interface InstanciaMusicKit {
  readonly version?: string;
  readonly isAuthorized: boolean;
  readonly previewOnly?: boolean;
  readonly storefrontId?: string;
  readonly playbackState: number;
  readonly currentPlaybackTime: number;
  readonly currentPlaybackDuration: number;
  readonly nowPlayingItem: ElementoMusicKit | null | undefined;
  readonly nowPlayingItemIndex: number;
  readonly queue: {
    readonly items: ElementoMusicKit[];
    /** Which one is playing. `splice` does not correct it, even when something before it is removed. */
    position?: number;
    /** The next one that can be played, or -1 if there is none left. */
    readonly nextPlayableItemIndex?: number;
    splice(i: number, n: number, e?: unknown[]): unknown;
  };
  /**
   * Kilobits per second: 64 or 256. MusicKit decides when loading, depending on how good it thinks the
   * network is.
   */
  bitrate?: number;
  volume: number;
  shuffleMode: number;
  repeatMode: number;
  /** When the queue ends, goes on with similar music. */
  autoplayEnabled?: boolean;
  /** The same as `shuffleMode`, as yes or no. It is the one the page uses. */
  shuffle?: boolean;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop?(): Promise<void>;
  seekToTime(segundos: number): Promise<void>;
  skipToNextItem(): Promise<void>;
  skipToPreviousItem(): Promise<void>;
  changeToMediaAtIndex(indice: number): Promise<void>;
  authorize?(): Promise<unknown>;
  hasMusicSubscription?(): Promise<boolean>;
  /** Internal. If it ever goes missing, the rounded value is used. */
  readonly _mediaItemPlayback?: { readonly _currentPlayer?: { readonly currentTime?: number } };
  setQueue?(opciones: Record<string, unknown>): Promise<unknown>;
  playNext?(opciones: Record<string, unknown>): Promise<unknown>;
  playLater?(opciones: Record<string, unknown>): Promise<unknown>;
  readonly api?: {
    music?(
      ruta: string,
      parametros: Record<string, unknown>,
      /** The page's version reads `method`; the documented one, `fetchOptions`. Both are sent. */
      opciones?: { method: string; body?: unknown; fetchOptions: { method: string; body?: string } },
    ): Promise<{ status?: number; data?: RespuestaBusqueda & Grupo }>;
  };
  addEventListener(evento: string, funcion: (dato: never) => void): void;
}

type Grupo = { data?: ElementoMusicKit[]; next?: string };

interface RespuestaBusqueda {
  results?: { songs?: Grupo; albums?: Grupo; artists?: Grupo; playlists?: Grupo };
}

export interface ElementoMusicKit {
  id: string;
  isLiveRadioStation?: boolean;
  attributes?: {
    name?: string;
    artistName?: string;
    albumName?: string;
    canEdit?: boolean;
    durationInMillis?: number;
    artwork?: { url?: string };
    url?: string;
    trackNumber?: number;
    discNumber?: number;
    genreNames?: string[];
    composerName?: string;
    releaseDate?: string;
    contentRating?: string;
    curatorName?: string;
    playParams?: { catalogId?: string; kind?: string };
    /** Timed lyrics, in TTML. */
    ttml?: string;
    ttmlLocalizations?: string;
    /** 1: favorite. -1: "suggest less". */
    personalRating?: number;
  };
}

export interface OpcionesGancho {
  selectores: { barra: string; iniciarSesion: string; audio: string; fila: string; tituloFila: string };
  /** The best quality the page offers, in kilobits per second. */
  kbps: number;
  /** How long to wait for MusicKit to appear before giving up on it. */
  esperaMs: number;
}

/**
 * Runs INSIDE Apple's page. Electron serializes it with `toString()`, so it cannot use anything outside its
 * own body: no imports and no constants from the file (types are fine, because they vanish when compiled).
 *
 * It leaves nothing on `window`: it receives two functions from the preload and that is all.
 */
export function ganchoMusicKit(
  avisar: (mensaje: MensajeApple) => void,
  alRecibirOrden: (funcion: (orden: OrdenApple) => void) => void,
  opciones: OpcionesGancho,
): void {
  type Global = {
    getInstance?: () => InstanciaMusicKit;
    version?: string;
    PlaybackStates?: Record<string, unknown>;
  };
  const kit = (): Global | undefined => (window as unknown as { MusicKit?: Global }).MusicKit;

  let mk: InstanciaMusicKit | null = null;
  let comprobado = false;
  const identificadores = new WeakMap<object, string>();
  let contador = 0;
  let ultimaCola = '';
  let ultimaSesion = '';
  /** Last position sent, to report only when the real one strays from the calculated one. */
  let referencia = { ms: 0, marca: 0, suena: false };
  /** Whether what is playing is a 30-second preview. Null until something plays. */
  let muestra: boolean | null = null;
  let suscrita: boolean | null = null;
  /** Song released after a long pause, to pick it up where it was. */
  let soltada: { id: string; ms: number } | null = null;
  /** Halfway through an edit the queue and its position do not match: it is not reported. */
  let editando = false;
  /** One click on a song in a playlist plays it, with the rest behind. */
  let unClic = true;
  /** And the whole playlist gets shuffled, starting with it. */
  let clicAleatorio = true;
  /** When a song in a playlist was clicked, and when the page set its last queue. */
  let pulsada = 0;
  let ultimaPuesta = 0;
  /**
   * On a radio station MusicKit switches controllers and says there is no shuffle, though nobody turned it
   * off.
   */
  const modos = { aleatorio: false, repetir: 'no' as 'no' | 'todas' | 'una' };

  const instancia = (): InstanciaMusicKit | null => {
    try {
      return kit()?.getInstance?.() ?? null;
    } catch {
      return null;
    }
  };

  // ---------------------------------------------------------------- Reading

  const leerPista = (item: ElementoMusicKit): PistaApple => {
    const a = item.attributes ?? {};
    return {
      id: String(a.playParams?.catalogId ?? item.id),
      titulo: a.name ?? '',
      artista: a.artistName ?? '',
      album: a.albumName ?? '',
      duracionMs: a.durationInMillis ?? 0,
      caratula: a.artwork?.url?.replace('{w}', '1000').replace('{h}', '1000').replace('{f}', 'jpg'),
      url: a.url,
      numero: a.trackNumber,
      disco: a.discNumber,
      generos: a.genreNames ? [...a.genreNames] : undefined,
      compositor: a.composerName,
      fecha: a.releaseDate,
      explicita: a.contentRating === 'explicit',
    };
  };

  /**
   * MusicKit rounds to seconds, and lyrics need more. Its internal player gives the fine value. The audio
   * element not always does: with full songs, Apple chains them in a single stream and its clock does not go
   * back to zero for each one.
   */
  const posicionMs = (m: InstanciaMusicKit): number => {
    const gruesa = Number.isFinite(m.currentPlaybackTime) ? m.currentPlaybackTime : 0;
    const finas = [
      // oxlint-disable-next-line no-underscore-dangle -- that is what Apple calls it
      m._mediaItemPlayback?._currentPlayer?.currentTime,
      document.querySelector<HTMLMediaElement>(opciones.selectores.audio)?.currentTime,
    ];
    const buena = finas.find((fina) => typeof fina === 'number' && Math.abs(fina - gruesa) <= 1);
    return Math.max(0, Math.round((buena ?? gruesa) * 1000));
  };

  // Values of MusicKit.PlaybackStates.
  const traducirEstado = (n: number): 'detenido' | 'cargando' | 'reproduciendo' | 'pausado' => {
    if (n === 2) return 'reproduciendo';
    if (n === 3) return 'pausado';
    // 1 loading, 5 ended (another one follows), 6 seeking, 8 waiting, 9 stalled.
    if (n === 1 || n === 5 || n === 6 || n === 8 || n === 9) return 'cargando';
    return 'detenido';
  };

  const enviarEstado = (): void => {
    if (!mk) return;
    const item = mk.nowPlayingItem ?? null;
    // Once released, to the outside it is still paused. If something else starts from the page, that
    // prevails. Only 1 and 2 count: when stopping, MusicKit also goes through "seeking" (4, 6, 4).
    if (soltada && (mk.playbackState === 1 || mk.playbackState === 2)) soltada = null;
    if (soltada) return;
    const ms = posicionMs(mk);
    // When a song ends there is a fleeting "paused" before "ended" (2, 3, 5).
    const acabando = mk.playbackState === 3 && ms > 0 && ms >= mk.currentPlaybackDuration * 1000 - 400;
    const estado = acabando ? 'cargando' : traducirEstado(mk.playbackState);
    const pista = item ? leerPista(item) : null;
    const real = mk.currentPlaybackDuration;
    // Without a subscription the song "lasts" 3 minutes but only 30 seconds play: that is the real test.
    if (
      pista &&
      estado === 'reproduciendo' &&
      real > 0 &&
      pista.duracionMs > 45_000 &&
      muestra !== real < 35
    ) {
      muestra = real < 35;
      enviarSesion();
    }
    if (pista && Number.isFinite(real) && real > 0) pista.duracionMs = Math.round(real * 1000);
    referencia = { ms, marca: Date.now(), suena: estado === 'reproduciendo' };
    avisar({
      tipo: 'estado',
      estado,
      pista,
      posicionMs: ms,
      volumen: mk.volume,
      ...modos,
      posicionable: item !== null && !item.isLiveRadioStation,
    });
  };

  const enviarPosicion = (): void => {
    if (!mk || soltada) return;
    const ms = posicionMs(mk);
    const ahora = Date.now();
    const prevista = referencia.ms + (referencia.suena ? ahora - referencia.marca : 0);
    if (Math.abs(ms - prevista) < 700) return;
    referencia = { ms, marca: ahora, suena: referencia.suena };
    avisar({ tipo: 'posicion', ms });
  };

  const idCola = (item: ElementoMusicKit): string => {
    let id = identificadores.get(item);
    if (!id) identificadores.set(item, (id = `apple-${++contador}`));
    return id;
  };

  const elementosCola = (): ElementoMusicKit[] => (Array.isArray(mk?.queue?.items) ? mk.queue.items : []);

  const enviarCola = (): void => {
    if (!mk || soltada || editando) return;
    const todos = elementosCola();
    const actual = mk.nowPlayingItemIndex;
    // A whole library can be the queue: only the nearby part is sent.
    const desde = Math.max(0, actual - 30);
    const visibles = todos.slice(desde, desde + 230);
    const mensaje: MensajeApple = {
      tipo: 'cola',
      elementos: visibles.map((item) => ({ idCola: idCola(item), pista: leerPista(item) })),
      indice: actual < 0 ? -1 : actual - desde,
      total: {
        canciones: todos.length,
        duracionMs: todos.reduce((suma, item) => suma + (item.attributes?.durationInMillis ?? 0), 0),
      },
    };
    const firma = `${mensaje.indice}|${todos.length}|${mensaje.elementos.map((e) => e.idCola).join()}`;
    if (firma === ultimaCola) return;
    ultimaCola = firma;
    avisar(mensaje);
  };

  const enviarSesion = (): void => {
    if (!mk) return;
    const mensaje: MensajeApple = {
      tipo: 'sesion',
      iniciada: mk.isAuthorized === true,
      soloMuestras: muestra ?? (!mk.isAuthorized || mk.previewOnly === true || suscrita === false),
      kbps: mk.bitrate ?? null,
      tienda: mk.storefrontId ?? null,
      autoplay: mk.autoplayEnabled ?? null,
    };
    const firma = JSON.stringify(mensaje);
    if (firma === ultimaSesion) return;
    ultimaSesion = firma;
    avisar(mensaje);
  };

  /** The session changed: what was known about the subscription no longer holds. */
  const revisarSesion = (): void => {
    const m = mk;
    muestra = null;
    suscrita = null;
    enviarSesion();
    if (!m?.isAuthorized) return;
    consultarFavorita();
    // In a promise: if Apple removes or changes the method, nothing breaks.
    void Promise.resolve()
      .then(() => m.hasMusicSubscription?.())
      .then((tiene) => {
        if (mk !== m || typeof tiene !== 'boolean') return;
        suscrita = tiene;
        enviarSesion();
      })
      .catch(() => {});
  };

  /** Catalog songs carry a number; those people have uploaded themselves, `i.…`. */
  const claveFavorita = (id: string): string => (/^\d+$/.test(id) ? 'songs' : 'library-songs');

  let esperaFavorita: ReturnType<typeof setTimeout> | undefined;
  /** Asks whether what is playing is a favorite, just as the page does in its menus. */
  const consultarFavorita = (): void => {
    clearTimeout(esperaFavorita);
    const m = mk;
    const item = m?.nowPlayingItem;
    if (!m?.isAuthorized || !item || item.isLiveRadioStation) return;
    const { id } = leerPista(item);
    const clave = claveFavorita(id);
    // When skipping songs quickly, only the last one is asked about.
    esperaFavorita = setTimeout(() => {
      const donde = clave === 'songs' ? `catalog/${m.storefrontId ?? 'es'}` : 'me/library';
      void Promise.resolve()
        .then(() =>
          m.api?.music?.(`/v1/${donde}`, {
            [`ids[${clave}]`]: id,
            [`fields[${clave}]`]: 'personalRating',
            'omit[resource]': 'autos',
          }),
        )
        .then((respuesta) => {
          const datos = respuesta?.data?.data;
          if (datos?.length)
            avisar({
              tipo: 'favorita',
              id,
              activa: datos[0]?.attributes?.personalRating === 1,
              fallo: false,
            });
        })
        .catch(() => {});
    }, 700);
  };

  const ponerFavorita = async (m: InstanciaMusicKit, id: string, activa: boolean): Promise<void> => {
    const method = activa ? 'POST' : 'DELETE';
    let bien = false;
    try {
      const respuesta = await m.api?.music?.(
        '/v1/me/favorites',
        { [`ids[${claveFavorita(id)}]`]: id },
        { method, fetchOptions: { method } },
      );
      bien = respuesta?.status !== undefined && respuesta.status >= 200 && respuesta.status < 300;
    } catch {
      // No network or no permission: it is reported below.
    }
    avisar({ tipo: 'favorita', id, activa: bien ? activa : !activa, fallo: !bien });
  };

  const pedirCalidad = (): void => {
    if (mk && typeof mk.bitrate === 'number' && mk.bitrate < opciones.kbps) mk.bitrate = opciones.kbps;
  };

  // ---------------------------------------------------------------- Connection

  const comprobar = (m: InstanciaMusicKit | null): void => {
    const lista: Extract<MensajeApple, { tipo: 'comprobado' }>['comprobaciones'] = [];
    const probar = (id: string, critica: boolean, prueba: () => boolean): void => {
      let correcta = false;
      let detalle: string | undefined;
      try {
        correcta = prueba();
      } catch (error) {
        detalle = String(error).slice(0, 200);
      }
      lista.push({ id, critica, correcta, ...(detalle ? { detalle } : {}) });
    };
    const metodos = (...nombres: string[]): boolean =>
      m !== null && nombres.every((n) => typeof (m as unknown as Record<string, unknown>)[n] === 'function');

    probar('musickit', true, () => kit() !== undefined);
    probar('instancia', true, () => m !== null);
    probar('eventos', true, () => metodos('addEventListener'));
    probar('control', true, () =>
      metodos('play', 'pause', 'skipToNextItem', 'skipToPreviousItem', 'seekToTime'),
    );
    probar('estados', true, () => {
      const estados = kit()?.PlaybackStates;
      return estados?.['playing'] === 2 && estados['paused'] === 3;
    });
    probar('volumen', false, () => typeof m?.volume === 'number');
    probar('modos', false, () => typeof m?.shuffleMode === 'number' && typeof m.repeatMode === 'number');
    probar('cola', false, () => Array.isArray(m?.queue.items) && metodos('changeToMediaAtIndex'));
    probar('buscar', false, () => typeof m?.api?.music === 'function' && metodos('setQueue'));
    probar('editar-cola', false, () => typeof m?.queue.splice === 'function');
    probar('calidad', false, () => typeof m?.bitrate === 'number');
    probar('soltar', false, () => metodos('stop'));
    probar('barra', false, () => document.querySelector(opciones.selectores.barra) !== null);
    comprobado = true;
    avisar({ tipo: 'comprobado', version: kit()?.version ?? m?.version ?? null, comprobaciones: lista });
  };

  const leerModos = (): void => {
    if (!mk) return;
    modos.aleatorio = mk.shuffleMode === 1;
    modos.repetir = mk.repeatMode === 1 ? 'una' : mk.repeatMode === 2 ? 'todas' : 'no';
  };

  const conectar = (nueva: InstanciaMusicKit): void => {
    mk = nueva;
    ultimaCola = '';
    ultimaSesion = '';
    soltada = null;
    comprobar(nueva);
    // A replaced instance keeps emitting: its events are ignored.
    const oir = (evento: string, funcion: () => void): void =>
      nueva.addEventListener(evento, () => {
        if (mk === nueva) funcion();
      });
    for (const evento of [
      'playbackStateDidChange',
      'nowPlayingItemDidChange',
      'playbackDurationDidChange',
      'playbackVolumeDidChange',
    ]) {
      oir(evento, enviarEstado);
    }
    for (const evento of ['repeatModeDidChange', 'shuffleModeDidChange']) {
      oir(evento, () => {
        leerModos();
        enviarEstado();
      });
    }
    for (const evento of [
      'queueItemsDidChange',
      'queuePositionDidChange',
      'nowPlayingItemDidChange',
      'shuffleModeDidChange',
    ]) {
      oir(evento, enviarCola);
    }
    oir('nowPlayingItemDidChange', consultarFavorita);
    oir('playbackTimeDidChange', enviarPosicion);
    for (const evento of ['authorizationStatusDidChange', 'userTokenDidChange']) oir(evento, revisarSesion);
    oir('playbackBitrateDidChange', () => {
      pedirCalidad();
      enviarSesion();
    });
    for (const evento of ['storefrontCountryCodeDidChange', 'autoplayEnabledDidChange'])
      oir(evento, enviarSesion);
    nueva.addEventListener(
      'mediaPlaybackError',
      (error: { name?: string; errorCode?: string; message?: string }) =>
        avisar({
          tipo: 'error',
          codigo: String(error?.errorCode ?? error?.name ?? error?.message ?? 'desconocido').slice(0, 200),
        }),
    );
    oir('drmUnsupported', () => avisar({ tipo: 'error', codigo: 'DRM_UNSUPPORTED' }));
    leerModos();
    envolverCola(nueva);
    pedirCalidad();
    revisarSesion();
    enviarEstado();
    enviarCola();
  };

  /**
   * When playing a song or a playlist, the page turns shuffle off (`shuffle = false`) and then sets the
   * queue. Here it is left as it was. MusicKit then shuffles the new queue and puts the chosen song first,
   * but keeps pointing at its old place: another one would play.
   */
  const envolverCola = (m: InstanciaMusicKit): void => {
    const ponerCola = m.setQueue;
    if (typeof ponerCola !== 'function' || typeof m.queue.position !== 'number') return;
    let enCurso = 0;
    try {
      Object.defineProperty(m, 'shuffle', {
        configurable: true,
        get: () => m.shuffleMode === 1,
        // katxi and MusicKit use `shuffleMode`: only the page comes through here.
        set: (activo: boolean) => {
          if (activo) m.shuffleMode = 1;
        },
      });
      m.setQueue = async (opcionesCola) => {
        const { id } = (opcionesCola['startWith'] ?? {}) as { id?: string };
        const barajar = clicAleatorio && Date.now() - pulsada < 3000;
        ultimaPuesta = Date.now();
        // For a long playlist all the songs are requested before starting, and that takes time.
        if (enCurso++ === 0) avisar({ tipo: 'preparando', activo: true });
        const resultado = await ponerCola.call(m, opcionesCola).finally(() => {
          if (--enCurso === 0) avisar({ tipo: 'preparando', activo: false });
        });
        if (!id) return resultado;
        if (barajar) m.shuffleMode = 1;
        if (m.shuffleMode !== 1) return resultado;
        const indice = elementosCola().findIndex(
          (item) => item.id === id || item.attributes?.playParams?.catalogId === id,
        );
        if (indice >= 0 && indice !== m.queue.position) m.queue.position = indice;
        return resultado;
      };
    } catch {
      // If one day this is not allowed, the page stays as it is.
    }
  };

  /**
   * MusicKit may replace its instance while navigating; it is checked when there is a reason, not on a timer.
   */
  const reconectar = (): boolean => {
    const ahora = instancia();
    if (ahora && ahora !== mk) conectar(ahora);
    return mk !== null;
  };

  // ---------------------------------------------------------------- Commands

  /**
   * On an individual plan, a paused song still takes up the only playback allowed and can cut the music on
   * the phone. Stopping it completely frees the slot.
   */
  const soltar = async (m: InstanciaMusicKit): Promise<void> => {
    const item = m.nowPlayingItem;
    if (m.playbackState !== 3 || !item || item.isLiveRadioStation || typeof m.stop !== 'function') return;
    soltada = { id: leerPista(item).id, ms: posicionMs(m) };
    await m.stop();
  };

  /**
   * MusicKit silently drops a `play` or a `pause` that comes less than 250 ms after the previous one, and
   * each attempt extends the wait. The remaining time is waited out so that no key press is lost.
   */
  const ultimaVez = { play: 0, pause: 0 };
  const sinPrisa = async (m: InstanciaMusicKit, que: 'play' | 'pause'): Promise<void> => {
    const falta = ultimaVez[que] + 270 - Date.now();
    if (falta > 0) await new Promise((listo) => setTimeout(listo, falta));
    ultimaVez[que] = Date.now();
    await m[que]();
  };
  const tocar = (m: InstanciaMusicKit): Promise<void> => sinPrisa(m, 'play');
  const pausar = async (m: InstanciaMusicKit): Promise<void> => {
    await sinPrisa(m, 'pause');
    await new Promise((listo) => setTimeout(listo, 30));
    // The page itself may have paused and resumed right before: then this is the one that gets dropped.
    if (m.playbackState === 2) await sinPrisa(m, 'pause');
  };

  const reproducir = async (m: InstanciaMusicKit): Promise<void> => {
    const previa = soltada;
    soltada = null;
    await tocar(m);
    const item = m.nowPlayingItem;
    if (previa && previa.ms > 0 && item && leerPista(item).id === previa.id) {
      await m.seekToTime(previa.ms / 1000);
      enviarEstado();
    }
  };

  const repiteUna = (m: InstanciaMusicKit): boolean => m.repeatMode === 1 && Boolean(m.nowPlayingItem);
  /** At the end of the queue, back to the first one: that is what katxi does with your files. */
  const proxima = (m: InstanciaMusicKit): number => {
    const indice = m.queue.nextPlayableItemIndex ?? m.nowPlayingItemIndex + 1;
    return indice >= 0 && indice < m.queue.items.length ? indice : 0;
  };

  const irAlIndice = async (m: InstanciaMusicKit, id: string): Promise<void> => {
    const indice = elementosCola().findIndex((item) => idCola(item) === id);
    if (indice < 0) return;
    await m.changeToMediaAtIndex(indice);
    await tocar(m);
  };

  /** Changes the queue without touching what is playing, which ends up at `actual`. */
  const editarCola = (m: InstanciaMusicKit, actual: number, cambiar: () => void): void => {
    const seMueve = actual !== m.nowPlayingItemIndex;
    // If the position cannot be corrected, "next" would skip a song.
    if (seMueve && typeof m.queue.position !== 'number') return;
    editando = true;
    try {
      cambiar();
      if (seMueve) m.queue.position = actual;
    } finally {
      editando = false;
    }
    enviarCola();
  };

  const quitarDeCola = (m: InstanciaMusicKit, id: string): void => {
    const indice = elementosCola().findIndex((item) => idCola(item) === id);
    const actual = m.nowPlayingItemIndex;
    if (indice < 0 || indice === actual) return;
    editarCola(m, indice < actual ? actual - 1 : actual, () => m.queue.splice(indice, 1));
  };

  const moverEnCola = (m: InstanciaMusicKit, id: string, destinoVisible: number): void => {
    const items = elementosCola();
    const origen = items.findIndex((item) => idCola(item) === id);
    const item = items[origen];
    const actual = m.nowPlayingItemIndex;
    const destino = Math.min(items.length - 1, Math.max(0, actual - 30) + destinoVisible);
    if (!item || origen === destino) return;
    if (origen === actual) {
      // What is playing is not taken out of the queue: it is those around it that switch sides.
      const baja = destino > actual;
      const otras = baja ? items.slice(actual + 1, destino + 1) : items.slice(destino, actual);
      editarCola(m, destino, () => {
        m.queue.splice(baja ? actual + 1 : destino, otras.length);
        m.queue.splice(baja ? actual : destino + 1, 0, otras);
      });
      return;
    }
    const nuevo =
      origen < actual && destino >= actual
        ? actual - 1
        : origen > actual && destino <= actual
          ? actual + 1
          : actual;
    editarCola(m, nuevo, () => {
      m.queue.splice(origen, 1);
      m.queue.splice(destino, 0, [item]);
    });
  };

  /**
   * Changes page without reloading, which would cut the music. If the link is in view, it is clicked. If not,
   * it is done like the browser's "back" button: the page listens to history changes and loads whatever the
   * address says. If one day it stops doing so, it is reloaded.
   */
  const navegar = (ruta: string): void => {
    const destino = new URL(ruta, location.href);
    const iguales = [...document.querySelectorAll<HTMLAnchorElement>('nav a[href], main a[href]')].filter(
      (a) => a.pathname === destino.pathname && a.search === destino.search,
    );
    // The logo leads to the same address as "New", but that one does reload.
    const enlace = iguales.find((a) => a.getAttribute('role') !== 'img') ?? iguales[0];
    if (enlace) {
      enlace.click();
      return;
    }
    const contenido = document.querySelector('main')?.parentElement;
    if (!contenido) {
      location.assign(destino.href);
      return;
    }
    const recargar = setTimeout(() => {
      vigia.disconnect();
      location.assign(destino.href);
    }, 6000);
    const vigia = new MutationObserver(() => {
      vigia.disconnect();
      clearTimeout(recargar);
    });
    vigia.observe(contenido, { childList: true, subtree: true });
    history.pushState(null, '', destino.href);
    dispatchEvent(new PopStateEvent('popstate', { state: null }));
  };

  /** Uses the page's own search, with its session. katxi neither sees nor needs the tokens. */
  type Hallado = Extract<MensajeApple, { tipo: 'resultados' }>['resultados'][number];
  const comoResultado = (
    tipo: Hallado['tipo'],
    { id, attributes }: ElementoMusicKit,
    subtitulo = '',
  ): Hallado => ({
    tipo,
    id: String(id),
    titulo: attributes?.name ?? '',
    subtitulo,
    caratula: attributes?.artwork?.url?.replace('{w}', '320').replace('{h}', '320').replace('{f}', 'jpg'),
  });

  const buscar = async (peticion: number, texto: string): Promise<void> => {
    let resultados: Hallado[] = [];
    try {
      const respuesta = await mk?.api?.music?.(`/v1/catalog/${mk.storefrontId ?? 'es'}/search`, {
        term: texto,
        types: 'songs,albums,artists,playlists',
        limit: 5,
      });
      const { songs, albums, artists, playlists } = respuesta?.data?.results ?? {};
      const grupo = (
        clase: Hallado['tipo'],
        datos: Grupo | undefined,
        subtitulo: (a: NonNullable<ElementoMusicKit['attributes']>) => string | undefined,
      ): Hallado[] =>
        (datos?.data ?? []).map((item) => comoResultado(clase, item, subtitulo(item.attributes ?? {})));
      resultados = [
        ...grupo('cancion', songs, (a) => a.artistName),
        ...grupo('album', albums, (a) => a.artistName).slice(0, 3),
        ...grupo('artista', artists, (a) => a.genreNames?.[0]).slice(0, 2),
        ...grupo('lista', playlists, (a) => a.curatorName).slice(0, 2),
      ];
    } finally {
      avisar({ tipo: 'resultados', peticion, resultados });
    }
  };

  /**
   * The library's playlists, a hundred at a time as Apple gives them. Failing is not the same as having none.
   */
  const leerListas = async (peticion: number): Promise<void> => {
    const resultados: Hallado[] = [];
    try {
      for (let desde = 0; desde < 600; desde += 100) {
        const respuesta = await mk?.api?.music?.('/v1/me/library/playlists', { limit: 100, offset: desde });
        const { data, next } = respuesta?.data ?? {};
        if (!data) throw new Error('no playlists');
        resultados.push(
          ...data.map((item) => ({
            ...comoResultado('lista', item),
            editable: item.attributes?.canEdit !== false,
          })),
        );
        if (!next || data.length === 0) break;
      }
      avisar({ tipo: 'resultados', peticion, resultados: resultados.slice(0, 600) });
    } catch {
      avisar({ tipo: 'hecho', peticion, bien: false });
    }
  };

  /** The same requests the page makes with "Add to Playlist" and "New Playlist". */
  const anadirALista = async ({
    peticion,
    id,
    destino,
  }: Extract<OrdenApple, { tipo: 'a-lista' }>): Promise<void> => {
    let bien = false;
    try {
      const data = [{ id, type: claveFavorita(id) }];
      const [ruta, body] =
        'lista' in destino
          ? [`/v1/me/library/playlists/${destino.lista}/tracks`, { data }]
          : [
              '/v1/me/library/playlists',
              { attributes: { name: destino.nombre }, relationships: { tracks: { data } } },
            ];
      const respuesta = await mk?.api?.music?.(
        ruta,
        {},
        { method: 'POST', body, fetchOptions: { method: 'POST', body: JSON.stringify(body) } },
      );
      bien = respuesta?.status !== undefined && respuesta.status >= 200 && respuesta.status < 300;
    } finally {
      avisar({ tipo: 'hecho', peticion, bien });
    }
  };

  /** Seconds from a TTML time: `62.5`, `62.5s`, `1:02.5` or `1:01:02.5`. */
  const segundosDe = (tiempo: string | null): number =>
    (tiempo ?? '')
      .replace(/s$/, '')
      .split(':')
      .reduce((total, parte) => total * 60 + Number(parte), 0);

  const msDe = (e: Element): number =>
    Math.max(0, Math.round(segundosDe(e.getAttribute('begin')) * 1000)) || 0;

  type Verso = Extract<MensajeApple, { tipo: 'letra' }>['lineas'][number];
  /** Each word, or syllable, comes in its own element, and the space separating it from the next, outside. */
  const palabrasDe = (verso: Element): NonNullable<Verso['palabras']> =>
    [...verso.querySelectorAll('span[begin]')]
      .filter((trozo) => !trozo.querySelector('span[begin]'))
      .map((trozo) => {
        let ultimo: Node | null = trozo;
        while (ultimo && !ultimo.nextSibling && ultimo.parentNode !== verso) ultimo = ultimo.parentNode;
        const espacio = /^\s/.test(ultimo?.nextSibling?.textContent ?? '') ? ' ' : '';
        return {
          ms: msDe(trozo),
          texto: `${(trozo.textContent ?? '').replace(/\s+/g, ' ').trim()}${espacio}`,
        };
      });

  /**
   * The lyrics the page itself shows, for when LRCLIB does not have the song. Only the parsed lyrics go
   * through: neither the request nor the session leaves the page.
   */
  const leerLetra = async (peticion: number, id: string): Promise<void> => {
    let lineas: Verso[] = [];
    let sincronizada = false;
    try {
      const respuesta = await mk?.api?.music?.(
        `/v1/catalog/${mk.storefrontId ?? 'es'}/songs/${id}/syllable-lyrics`,
        {},
      );
      const { ttml, ttmlLocalizations } = respuesta?.data?.data?.[0]?.attributes ?? {};
      const documento = new DOMParser().parseFromString(ttmlLocalizations || ttml || '', 'text/xml');
      const parrafos = [...documento.getElementsByTagName('p')];
      sincronizada = parrafos.some((p) => p.hasAttribute('begin'));
      lineas = parrafos.map((p) => {
        const texto = (p.textContent ?? '').replace(/\s+/g, ' ').trim();
        const palabras = palabrasDe(p);
        const cuadra =
          palabras.length > 1 &&
          palabras
            .map((x) => x.texto)
            .join('')
            .trim() === texto;
        return { ms: msDe(p), texto, ...(cuadra ? { palabras } : {}) };
      });
    } catch {
      // No lyrics, or no session: the answer is that there are none.
    } finally {
      avisar({ tipo: 'letra', peticion, sincronizada, lineas: lineas.filter((l) => l.texto).slice(0, 500) });
    }
  };

  const abrir = async (
    m: InstanciaMusicKit,
    orden: Extract<OrdenApple, { tipo: 'abrir' }>,
  ): Promise<void> => {
    if (orden.clase === 'artista') return navegar(`/${m.storefrontId ?? 'es'}/artist/${orden.id}`);
    const clave = { cancion: 'song', album: 'album', lista: 'playlist' }[orden.clase];
    if (orden.modo === 'siguiente') await m.playNext?.({ [clave]: orden.id });
    else if (orden.modo === 'final') await m.playLater?.({ [clave]: orden.id });
    else {
      await m.setQueue?.({ [clave]: orden.id, startPlaying: true });
      // Depending on the version, `startPlaying` is ignored if the queue was empty.
      if (m.playbackState !== 2 && m.playbackState !== 1) await tocar(m);
    }
    enviarCola();
  };

  const ejecutar = async (orden: OrdenApple): Promise<void> => {
    if (orden.tipo === 'navegar') return navegar(orden.ruta);
    if (orden.tipo === 'iniciar-sesion') {
      const boton = document.querySelector<HTMLElement>(opciones.selectores.iniciarSesion);
      if (boton) boton.click();
      else await instancia()?.authorize?.();
      return;
    }
    if (!reconectar() || !mk) return;
    const m = mk;
    if (soltada && orden.tipo === 'posicionar') {
      soltada.ms = orden.segundos * 1000;
      return;
    }
    // Changing song forgets the released one; touching the volume or the queue does not.
    if (['siguiente', 'anterior', 'detener', 'ir-a', 'abrir'].includes(orden.tipo)) soltada = null;
    switch (orden.tipo) {
      case 'reproducir':
        return reproducir(m);
      case 'soltar':
        return soltar(m);
      case 'pausar':
        return pausar(m);
      case 'detener':
        await pausar(m);
        return m.nowPlayingItem ? m.seekToTime(0) : undefined;
      case 'siguiente':
        // When repeating one song, MusicKit would play the same one again. Whoever presses wants the next
        // one.
        return repiteUna(m) ? m.changeToMediaAtIndex(proxima(m)) : m.skipToNextItem();
      case 'anterior': {
        // After three seconds, "previous" goes back to the start.
        const previa = m.nowPlayingItemIndex - 1;
        if (posicionMs(m) > 3000 || (repiteUna(m) && previa < 0)) return m.seekToTime(0);
        return repiteUna(m) ? m.changeToMediaAtIndex(previa) : m.skipToPreviousItem();
      }
      case 'posicionar':
        await m.seekToTime(orden.segundos);
        return enviarEstado();
      case 'volumen':
        m.volume = orden.valor;
        return;
      case 'aleatorio':
        m.shuffleMode = orden.activo ? 1 : 0;
        return;
      case 'repetir':
        m.repeatMode = orden.modo === 'una' ? 1 : orden.modo === 'todas' ? 2 : 0;
        return;
      case 'autoplay':
        // The page itself remembers it.
        m.autoplayEnabled = orden.activo;
        return enviarSesion();
      case 'favorita':
        return ponerFavorita(m, orden.id, orden.activa);
      case 'ir-a':
        return irAlIndice(m, orden.idCola);
      case 'quitar':
        return quitarDeCola(m, orden.idCola);
      case 'vaciar': {
        const actual = m.nowPlayingItemIndex;
        const sobran = elementosCola().length - actual - 1;
        if (sobran > 0) editarCola(m, actual, () => m.queue.splice(actual + 1, sobran));
        return;
      }
      case 'mover':
        return moverEnCola(m, orden.idCola, orden.destino);
      case 'abrir':
        return abrir(m, orden);
      case 'releer':
        ultimaSesion = '';
        enviarSesion();
        enviarEstado();
        return enviarCola();
    }
  };

  // Commands go in line: MusicKit gets confused if another one arrives halfway through. The limit prevents a
  // promise that never settles from leaving the controls dead.
  const limiteOrden = (): Promise<void> => new Promise((listo) => setTimeout(listo, 8000));
  let turno: Promise<void> = Promise.resolve();
  const avisarFallo = (error: unknown): void => {
    const { errorCode, name, message } = (error ?? {}) as Record<string, unknown>;
    avisar({ tipo: 'error', codigo: String(errorCode ?? name ?? message ?? error).slice(0, 200) });
  };
  alRecibirOrden((orden) => {
    // Searching does not touch playback: it does not wait its turn.
    if (orden.tipo === 'buscar') {
      void buscar(orden.peticion, orden.texto).catch(() => {});
      return;
    }
    if (orden.tipo === 'listas') {
      void leerListas(orden.peticion);
      return;
    }
    if (orden.tipo === 'a-lista') {
      void anadirALista(orden).catch(() => {});
      return;
    }
    if (orden.tipo === 'letra') {
      void leerLetra(orden.peticion, orden.id);
      return;
    }
    if (orden.tipo === 'opciones') {
      unClic = orden.unClic;
      clicAleatorio = orden.clicAleatorio;
      teclas = orden.teclas;
      return;
    }
    // These do not depend on what is loading. In line, the volume would not respond while a song loads.
    if (['volumen', 'aleatorio', 'repetir', 'favorita'].includes(orden.tipo)) {
      void ejecutar(orden).catch(avisarFallo);
      return;
    }
    turno = turno.then(() => Promise.race([ejecutar(orden), limiteOrden()])).catch(avisarFallo);
    if (orden.tipo === 'pausar' || orden.tipo === 'reproducir')
      turno = turno.then(() => avisar({ tipo: 'cumplida' }));
  });

  // ---------------------------------------------------------------- One click on a song

  /**
   * On the page, a click on a song in a playlist only selects it, and clicking its title goes to its own
   * page: you have to hit the button or double-click. With this, one click is enough, and it plays the same
   * as with two: the whole playlist in the queue, starting there.
   */
  let ultimaFila: Element | null = null;
  let repeticion: ReturnType<typeof setTimeout> | undefined;
  const alPulsar = (evento: MouseEvent): void => {
    const { target: destino, button, detail, ctrlKey, shiftKey, metaKey, altKey } = evento;
    // With Ctrl or Shift, several are being selected.
    if (button !== 0 || ctrlKey || shiftKey || metaKey || altKey) return;
    if (!(destino instanceof Element)) return;
    const fila = destino.closest(opciones.selectores.fila);
    if (!fila) return;
    pulsada = Date.now();
    if (!unClic) return;
    if (destino.closest(opciones.selectores.tituloFila)) {
      // Before the link finds out.
      evento.preventDefault();
      evento.stopPropagation();
    } else if (destino.closest('a, button, input, select, [role="button"], [role^="menu"]')) {
      // The other links and buttons in the row remain what they are.
      return;
    }
    // From the second click on, the page takes care of it.
    if (detail > 1) return;
    const poner = (): void => {
      pulsada = Date.now();
      ultimaFila = fila;
      fila.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    };
    clearTimeout(repeticion);
    // The page ignores a second song until a second has passed: it waits, and the last one clicked plays.
    const falta = ultimaPuesta + 1100 - Date.now();
    if (falta <= 0) poner();
    else if (fila !== ultimaFila) repeticion = setTimeout(poner, falta);
  };
  document.addEventListener('click', alPulsar, true);

  // ---------------------------------------------------------------- Keys

  /** katxi shortcuts without Ctrl or Alt, such as Space. Electron catches the others before they get here. */
  let teclas: string[] = [];
  /**
   * After clicking something with the mouse, Space is for pausing. With the Tab key, it belongs to the
   * control.
   */
  let porTeclado = false;
  document.addEventListener('pointerdown', () => (porTeclado = false), true);
  const alTeclear = (evento: KeyboardEvent): void => {
    if (evento.key === 'Tab') porTeclado = true;
    if (evento.ctrlKey || evento.altKey || evento.metaKey || evento.isComposing) return;
    const atajo = `${evento.shiftKey ? 'Shift+' : ''}${evento.code}`;
    if (!teclas.includes(atajo)) return;
    // Apple's components have their own tree: the real target is the first in the path.
    const [destino] = evento.composedPath();
    if (!(destino instanceof HTMLElement)) return;
    if (destino.isContentEditable || destino.matches('input, textarea, select, [role="slider"]')) return;
    if (porTeclado && destino.matches('button, a, [role="button"], [role^="menu"], [role="option"]')) return;
    evento.preventDefault();
    evento.stopPropagation();
    avisar({ tipo: 'atajo', atajo, repite: evento.repeat });
  };
  document.addEventListener('keydown', alTeclear, true);

  // ---------------------------------------------------------------- Initial wait

  const limite = Date.now() + opciones.esperaMs;
  const intentar = (): void => {
    if (reconectar()) return;
    if (Date.now() < limite) setTimeout(intentar, 300);
    else if (!comprobado) comprobar(null);
  };
  document.addEventListener('musickitconfigured', () => reconectar());
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', intentar, { once: true });
  else intentar();
}
