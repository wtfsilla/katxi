import type { Traductor } from '@shared/i18n/index';
import type { Orden } from '@shared/commands';
import type { Pista } from '@shared/types';
import { ficheroCaratula } from '../covers';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import type { Bus } from './bus';
import { ID_APP, v } from './bus';

const registro = crearRegistro('notifications');

const SERVICIO = {
  destino: 'org.freedesktop.Notifications',
  ruta: '/org/freedesktop/Notifications',
  interfaz: 'org.freedesktop.Notifications',
} as const;
const SENAL = { interfaz: SERVICIO.interfaz, ruta: SERVICIO.ruta } as const;

/** Waits for the change to settle: pressing "next" five times gives a single notification. */
const REPOSO_MS = 450;

export interface OpcionesNotificaciones {
  /** Whether to notify (enabled, and the window is not in front). */
  procede: () => boolean;
  traducir: () => Traductor;
  ordenar: (orden: Orden) => void;
  mostrar: () => void;
}

/** The body accepts HTML tags on many desktops: the text is escaped. */
export const escaparMarcas = (texto: string): string =>
  texto.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

/**
 * Notification for each song, with buttons. It talks directly to the desktop's service: Electron's does not
 * allow buttons with icons or replacing the previous one.
 */
export class Notificaciones {
  #id = 0;
  #capacidades: Set<string> | null = null;
  #reposo: NodeJS.Timeout | null = null;
  #suena = false;
  #pista: Pista | null = null;
  readonly #cancelar: (() => void)[] = [];

  constructor(
    private readonly bus: Bus,
    reproductor: Reproductor,
    private readonly opciones: OpcionesNotificaciones,
  ) {
    this.#pista = reproductor.estado.pista;
    this.#suena = reproductor.estado.estado === 'reproduciendo';
    // On a slow computer the music may start before there is a connection to the desktop.
    if (this.#suena) this.#programar();
    this.#cancelar.push(
      reproductor.al('pista', (pista) => {
        this.#pista = pista;
        this.#programar();
      }),
      reproductor.al('estado', ({ estado }) => {
        const suena = estado === 'reproduciendo';
        const empieza = suena && !this.#suena;
        const cambia = suena !== this.#suena && estado !== 'cargando';
        this.#suena = estado === 'cargando' ? this.#suena : suena;
        if (empieza && this.#id === 0) this.#programar();
        // With the notification in view, the button switches from pause to play.
        else if (cambia && this.#id !== 0) this.#programar();
      }),
      bus.alSenal({ ...SENAL, senal: 'ActionInvoked' }, ([id, accion]) => {
        if (id === this.#id) this.#accion(String(accion));
      }),
      bus.alSenal({ ...SENAL, senal: 'NotificationClosed' }, ([id]) => {
        if (id === this.#id) this.#id = 0;
      }),
      bus.alCambiarDueno(SERVICIO.destino, () => {
        // Another service (or a restarted one): neither the capabilities nor the identifier are valid any
        // more.
        this.#capacidades = null;
        this.#id = 0;
      }),
    );
  }

  get capacidades(): string[] {
    return [...(this.#capacidades ?? [])];
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    if (this.#reposo) clearTimeout(this.#reposo);
    this.retirar();
  }

  retirar(): void {
    if (this.#id === 0) return;
    void this.bus
      .llamar({ ...SERVICIO, metodo: 'CloseNotification', firma: 'u', datos: [this.#id] })
      .catch(() => {});
    this.#id = 0;
  }

  async leerCapacidades(): Promise<Set<string>> {
    if (this.#capacidades) return this.#capacidades;
    try {
      const [lista] = await this.bus.llamar({ ...SERVICIO, metodo: 'GetCapabilities', arrancar: true });
      this.#capacidades = new Set(Array.isArray(lista) ? lista.map(String) : []);
    } catch {
      this.#capacidades = new Set();
    }
    return this.#capacidades;
  }

  #programar(): void {
    if (this.#reposo) clearTimeout(this.#reposo);
    this.#reposo = setTimeout(() => {
      this.#reposo = null;
      void this.#enviar();
    }, REPOSO_MS);
  }

  async #enviar(): Promise<void> {
    const pista = this.#pista;
    // While paused, only a notification still in view is updated.
    if (!pista || !this.opciones.procede() || (!this.#suena && this.#id === 0)) return;
    const [capacidades, caratula] = await Promise.all([this.leerCapacidades(), ficheroCaratula(pista)]);
    if (this.#pista !== pista) return;
    const t = this.opciones.traducir();
    const conIconos = capacidades.has('action-icons');
    const cuerpo = [pista.artista, pista.album].filter(Boolean).join('\n');
    const acciones = capacidades.has('actions')
      ? [
          'default',
          t('bandeja.mostrar'),
          'media-skip-backward',
          t('rep.anterior'),
          this.#suena ? 'media-playback-pause' : 'media-playback-start',
          t(this.#suena ? 'rep.pausar' : 'rep.reproducir'),
          'media-skip-forward',
          t('rep.siguiente'),
        ]
      : [];
    try {
      const [id] = await this.bus.llamar({
        ...SERVICIO,
        metodo: 'Notify',
        firma: 'susssasa{sv}i',
        datos: [
          'katxi',
          this.#id,
          ID_APP,
          pista.titulo,
          capacidades.has('body-markup') ? escaparMarcas(cuerpo) : cuerpo,
          acciones,
          {
            'desktop-entry': v('s', ID_APP),
            category: v('s', 'x-katxi.track'),
            urgency: v('y', 0),
            transient: v('b', true),
            'suppress-sound': v('b', true),
            ...(conIconos ? { 'action-icons': v('b', true) } : {}),
            ...(caratula ? { 'image-path': v('s', caratula) } : {}),
          },
          -1,
        ],
      });
      if (typeof id === 'number') this.#id = id;
    } catch (error) {
      registro.aviso('could not notify about the song', error);
    }
  }

  #accion(accion: string): void {
    if (accion === 'default') this.opciones.mostrar();
    else if (accion === 'media-skip-backward') this.opciones.ordenar({ tipo: 'anterior' });
    else if (accion === 'media-skip-forward') this.opciones.ordenar({ tipo: 'siguiente' });
    else if (accion === 'media-playback-pause') this.opciones.ordenar({ tipo: 'pausar' });
    else if (accion === 'media-playback-start') this.opciones.ordenar({ tipo: 'reproducir' });
  }
}
