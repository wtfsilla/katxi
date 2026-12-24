import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { powerSaveBlocker } from 'electron';
import type { Estado } from '@shared/types';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import type { Bus } from './bus';
import { v } from './bus';
import { PORTAL, ficha } from './portal';

const registro = crearRegistro('sleep');
/** A short pause is not worth releasing and asking again. */
const GRACIA_MS = 10_000;
/** If it has not started playing by then, it will not any time soon. */
const CARGA_MAXIMA_MS = 2 * 60_000;
const SOLO_SUSPENSION = 4;

export type MetodoInhibir = 'portal' | 'systemd' | 'chromium';

/**
 * Which method each desktop understands. KDE and GNOME listen to the portal; on Hyprland, Sway and the like,
 * the portal says yes but does nothing, and whoever suspends (hypridle, swayidle with systemd) does respect
 * `systemd-inhibit`.
 */
export function metodoPara(escritorio: string | undefined): MetodoInhibir {
  const nombres = (escritorio ?? '').toLowerCase().split(':');
  if (nombres.some((n) => ['kde', 'gnome', 'unity', 'cosmic'].includes(n))) return 'portal';
  if (nombres.some((n) => ['hyprland', 'sway', 'niri', 'river', 'wlroots', 'labwc'].includes(n)))
    return 'systemd';
  return 'chromium';
}

/** Prevents the computer from suspending by itself while music plays. The screen may still turn off. */
export class Inhibidor {
  #soltar: (() => void) | null = null;
  #gracia: NodeJS.Timeout | null = null;
  #carga: NodeJS.Timeout | null = null;
  #atascada = false;
  #activo = true;
  #pidiendo = false;
  #suena = false;
  #metodo: MetodoInhibir;
  readonly #cancelar: () => void;

  constructor(
    private readonly bus: Bus | null,
    reproductor: Reproductor,
    private readonly motivo: () => string,
    metodo = metodoPara(process.env['XDG_CURRENT_DESKTOP']),
  ) {
    this.#metodo = bus || metodo !== 'portal' ? metodo : 'chromium';
    // The music may have started before connecting to the desktop. `activar` decides.
    this.#seguir(reproductor.estado);
    this.#cancelar = reproductor.al('estado', (estado) => {
      if (this.#seguir(estado)) this.#revisar();
    });
  }

  get inhibiendo(): boolean {
    return this.#soltar !== null;
  }

  get metodo(): MetodoInhibir {
    return this.#metodo;
  }

  activar(activo: boolean): void {
    this.#activo = activo;
    this.#revisar();
  }

  cerrar(): void {
    this.#cancelar();
    if (this.#gracia) clearTimeout(this.#gracia);
    if (this.#carga) clearTimeout(this.#carga);
    this.#soltar?.();
    this.#soltar = null;
  }

  /**
   * Notes whether it is playing and says if that changed. Loading counts, but not forever: the network may
   * never come back.
   */
  #seguir({ estado }: { estado: Estado }): boolean {
    if (estado !== 'cargando') {
      if (this.#carga) clearTimeout(this.#carga);
      this.#carga = null;
      this.#atascada = false;
    } else {
      this.#carga ??= setTimeout(() => {
        this.#atascada = true;
        if (this.#seguir({ estado })) this.#revisar();
      }, CARGA_MAXIMA_MS);
    }
    const suena = estado === 'reproduciendo' || (estado === 'cargando' && !this.#atascada);
    const cambia = suena !== this.#suena;
    this.#suena = suena;
    return cambia;
  }

  #revisar(): void {
    if (this.#gracia) clearTimeout(this.#gracia);
    this.#gracia = null;
    if (this.#activo && this.#suena) void this.#inhibir();
    else if (this.#soltar) {
      this.#gracia = setTimeout(
        () => {
          this.#soltar?.();
          this.#soltar = null;
        },
        this.#activo ? GRACIA_MS : 0,
      );
    }
  }

  async #inhibir(): Promise<void> {
    if (this.#soltar || this.#pidiendo) return;
    this.#pidiendo = true;
    try {
      if (this.#metodo === 'portal' && this.bus) this.#soltar = await this.#porPortal(this.bus);
      else if (this.#metodo === 'systemd') this.#soltar = this.#porSystemd();
      this.#soltar ??= this.#porChromium();
    } catch (error) {
      registro.aviso("the portal refused; using Chromium's method", error);
      this.#soltar = this.#porChromium();
    } finally {
      this.#pidiendo = false;
    }
    // The music may have stopped while asking.
    if (!this.#suena) this.#revisar();
  }

  async #porPortal(bus: Bus): Promise<() => void> {
    const [peticion] = await bus.llamar({
      ...PORTAL,
      interfaz: 'org.freedesktop.portal.Inhibit',
      metodo: 'Inhibit',
      firma: 'sua{sv}',
      datos: ['', SOLO_SUSPENSION, { handle_token: v('s', ficha()), reason: v('s', this.motivo()) }],
      arrancar: true,
    });
    return () => {
      void bus
        .llamar({
          destino: PORTAL.destino,
          ruta: String(peticion),
          interfaz: 'org.freedesktop.portal.Request',
          metodo: 'Close',
        })
        .catch(() => {});
    };
  }

  #porSystemd(): () => void {
    // `cat` ends when its input closes, also if katxi dies suddenly.
    const proceso: ChildProcess = spawn(
      'systemd-inhibit',
      ['--what=idle:sleep', '--mode=block', '--who=katxi', `--why=${this.motivo()}`, 'cat'],
      { stdio: ['pipe', 'ignore', 'ignore'] },
    );
    let deReserva: (() => void) | null = null;
    proceso.once('error', () => (deReserva = this.#porChromium()));
    return () => {
      proceso.stdin?.end();
      deReserva?.();
    };
  }

  #porChromium(): () => void {
    this.#metodo = 'chromium';
    const id = powerSaveBlocker.start('prevent-app-suspension');
    return () => {
      powerSaveBlocker.stop(id);
    };
  }
}
