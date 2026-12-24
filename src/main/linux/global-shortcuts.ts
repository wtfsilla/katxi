import { globalShortcut } from 'electron';
import type { AccionGlobal } from '@shared/shortcuts';
import { ATAJOS_GLOBALES } from '@shared/shortcuts';
import type { Traductor } from '@shared/i18n/index';
import type { EstadoAtajos } from '@shared/types';
import { crearRegistro } from '../log';
import type { Bus } from './bus';
import { v } from './bus';
import { PORTAL, ficha, pedirAlPortal, versionPortal } from './portal';

const registro = crearRegistro('shortcuts');
const INTERFAZ = 'org.freedesktop.portal.GlobalShortcuts';

/**
 * Shortcuts that work with katxi in the background. On Wayland only the desktop can grant them, through the
 * portal; on X11 they are requested directly.
 */
export class AtajosGlobales {
  #estado: EstadoAtajos = 'inactivos';
  #sesion: string | null = null;
  #cancelar: () => void = () => {};

  constructor(
    private readonly bus: Bus | null,
    private readonly esWayland: boolean,
    private readonly ejecutar: (accion: AccionGlobal) => void,
  ) {}

  get estado(): EstadoAtajos {
    return this.#estado;
  }

  async activar(t: Traductor): Promise<EstadoAtajos> {
    await this.desactivar();
    if (this.bus && (await versionPortal(this.bus, INTERFAZ)) > 0) {
      this.#estado = await this.#porPortal(this.bus, t);
    } else {
      this.#estado = this.esWayland ? 'no-disponibles' : this.#porX11();
    }
    registro.info(`global shortcuts: ${this.#estado}`);
    return this.#estado;
  }

  async desactivar(): Promise<void> {
    globalShortcut.unregisterAll();
    this.#cancelar();
    this.#cancelar = () => {};
    this.#estado = 'inactivos';
    if (this.bus && this.#sesion) {
      const ruta = this.#sesion;
      this.#sesion = null;
      await this.bus
        .llamar({
          destino: PORTAL.destino,
          ruta,
          interfaz: 'org.freedesktop.portal.Session',
          metodo: 'Close',
        })
        .catch(() => {});
    }
  }

  async #porPortal(bus: Bus, t: Traductor): Promise<EstadoAtajos> {
    try {
      const creada = await pedirAlPortal(bus, INTERFAZ, 'CreateSession', 'a{sv}', (opciones) => [
        { ...opciones, session_handle_token: v('s', ficha()) },
      ]);
      const sesion = creada?.['session_handle'];
      if (typeof sesion !== 'string') return 'rechazados';
      this.#sesion = sesion;
      this.#cancelar = bus.alSenal(
        { interfaz: INTERFAZ, senal: 'Activated', ruta: PORTAL.ruta },
        ([origen, id]) => {
          const atajo = ATAJOS_GLOBALES.find((a) => a.id === id);
          if (origen === sesion && atajo) this.ejecutar(atajo.id);
        },
      );
      const atajos = ATAJOS_GLOBALES.map(({ id, texto, portal }) => [
        id,
        { description: v('s', t(texto)), preferred_trigger: v('s', portal) },
      ]);
      const concedidos = await pedirAlPortal(
        bus,
        INTERFAZ,
        'BindShortcuts',
        'oa(sa{sv})sa{sv}',
        (opciones) => [sesion, atajos, '', opciones],
      );
      return concedidos ? 'portal' : 'rechazados';
    } catch (error) {
      registro.aviso('the portal did not accept the shortcuts', error);
      return 'rechazados';
    }
  }

  #porX11(): EstadoAtajos {
    const logrados = ATAJOS_GLOBALES.filter(({ id, electron }) =>
      globalShortcut.register(electron, () => this.ejecutar(id)),
    );
    if (logrados.length < ATAJOS_GLOBALES.length) {
      registro.aviso(
        `${ATAJOS_GLOBALES.length - logrados.length} shortcuts are already used by another program`,
      );
    }
    return logrados.length > 0 ? 'x11' : 'rechazados';
  }
}
