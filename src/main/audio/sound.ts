import type { Config } from '@shared/config';
import type { EstadoSonido } from '@shared/types';
import { Emisor } from '../emitter';
import { buscarPrograma } from '../local/mpv';
import { crearRegistro } from '../log';
import { Filtro, NODO_ECUALIZADOR } from './filter';
import type { SalidaAudio } from './pulse';
import { Pulso } from './pulse';

const registro = crearRegistro('sound');
const INTENTOS_MOVER = 5;

export interface OpcionesSonido {
  config: () => Config['audio'];
  /** Processes whose sound belongs to katxi. Not mpv: it chooses its own output. */
  pids: () => number[];
  /** Tells mpv where to play. Null: the system's output. */
  ponerSalidaLocal: (nombre: string | null) => void;
  carpeta: string;
}

/**
 * Decides where katxi's sound comes out: straight to the chosen output or through the equalizer. With
 * everything at its defaults it touches nothing and the desktop decides.
 */
export class Sonido extends Emisor<{ cambio: EstadoSonido }> {
  readonly #pulso: Pulso | null;
  readonly #filtro: Filtro | null;
  #salidas: SalidaAudio[] = [];
  #indices = new Map<number, string>();
  #porDefecto = '';
  #estadoFiltro: EstadoSonido['ecualizador'] = 'inactivo';
  #aplicada: { activo: boolean; destino: string } | null = null;
  #turno: Promise<void> = Promise.resolve();
  #espera: NodeJS.Timeout | null = null;
  #ajustando = false;
  #ajustePendiente = false;
  #reintentos = 0;
  #arranque = 0;
  /** There is diverted katxi sound still to be returned to the system's output. */
  #devolver = false;

  constructor(private readonly opciones: OpcionesSonido) {
    super();
    const [pactl, pipewire, pwCli] = ['pactl', 'pipewire', 'pw-cli'].map((p) => buscarPrograma(p));
    this.#pulso = pactl ? new Pulso(pactl) : null;
    this.#filtro =
      this.#pulso && pipewire && pwCli ? Filtro.enCarpeta({ pipewire, pwCli }, opciones.carpeta) : null;
    if (!this.#filtro) this.#estadoFiltro = 'no-disponible';
  }

  estado(): EstadoSonido {
    return {
      disponible: this.#pulso !== null,
      ecualizador: this.#estadoFiltro,
      salidas: this.#salidas
        .filter((s) => s.nombre !== NODO_ECUALIZADOR)
        .map(({ nombre, descripcion }) => ({ nombre, descripcion, sistema: nombre === this.#porDefecto })),
    };
  }

  async iniciar(): Promise<void> {
    if (!this.#pulso) return;
    this.#pulso.al('flujo', () => this.#enFila(() => this.#encaminar()));
    this.#pulso.al('salidas', () => {
      // Plugging in headphones brings several notices in a row.
      if (this.#espera) clearTimeout(this.#espera);
      this.#espera = setTimeout(() => void this.aplicar(), 250);
    });
    this.#filtro?.al('salida', () => this.#seCayo());
    this.#pulso.vigilar();
    await this.aplicar();
  }

  /** Applies the current settings. */
  aplicar(): Promise<void> {
    return this.#enFila(async () => {
      await this.#leerSalidas();
      const { salida, ecualizador } = this.opciones.config();
      // Unplugged headphones do not leave katxi silent: it goes back to the system's output.
      const destino = this.#salidas.some((s) => s.nombre === salida) ? salida : '';
      const activo = ecualizador.activo && this.#filtro !== null;
      const previa = this.#aplicada;
      const desviado = this.#destinoFlujos() !== null;
      this.#aplicada = { activo, destino };

      if (activo && this.#filtro) {
        const falta = !this.#salidas.some((s) => s.nombre === NODO_ECUALIZADOR);
        if (!this.#filtro.enMarcha || falta || previa?.destino !== destino) {
          this.#filtro.arrancar(ecualizador.ganancias, destino);
          this.#arranque = Date.now();
          this.#estadoFiltro = (await this.#esperarNodo()) ? 'activo' : 'error';
          if (this.#estadoFiltro === 'error') {
            registro.error('the equalizer output did not appear');
            this.#filtro.parar();
          }
        }
      } else if (this.#filtro) {
        // First the sound is moved out and then the filter is removed, so that it does not cut.
        this.#estadoFiltro = 'inactivo';
      }
      this.opciones.ponerSalidaLocal(this.#destinoFlujos());
      this.#devolver = this.#destinoFlujos() === null && (desviado || this.#devolver);
      await this.#encaminar();
      if (!activo) this.#filtro?.parar();
      this.emitir('cambio', this.estado());
    });
  }

  /** Movement of the equalizer controls: without restarting anything. */
  ajustarGanancias(): void {
    this.#ajustePendiente = true;
    if (!this.#ajustando) void this.#ajustar();
  }

  /** One at a time and skipping those in between: when dragging, only the last one matters. */
  async #ajustar(): Promise<void> {
    this.#ajustando = true;
    while (this.#ajustePendiente) {
      this.#ajustePendiente = false;
      const nodo = this.#salidas.find((s) => s.nombre === NODO_ECUALIZADOR);
      if (!nodo?.idObjeto || !this.#filtro?.enMarcha) break;
      await this.#filtro.ajustar(nodo.idObjeto, this.opciones.config().ecualizador.ganancias);
    }
    this.#ajustando = false;
  }

  cerrar(): void {
    if (this.#espera) clearTimeout(this.#espera);
    this.#ajustePendiente = false;
    this.#pulso?.cerrar();
    this.#filtro?.parar();
  }

  /** Where the streams should go, or null if the system decides. */
  #destinoFlujos(): string | null {
    if (this.#estadoFiltro === 'activo') return NODO_ECUALIZADOR;
    return this.#aplicada?.destino || null;
  }

  /**
   * Takes katxi's sound to its place. Without an output of its own it is not touched, except once to undo a
   * diversion: moving it on every change would pin it to the old output if PipeWire has not yet accepted the
   * new one.
   */
  async #encaminar(): Promise<void> {
    if (!this.#pulso) return;
    const propio = this.#destinoFlujos();
    const destino = propio ?? (this.#devolver ? this.#porDefecto : null);
    if (!destino) return;
    for (let intento = 0; intento < INTENTOS_MOVER; intento++) {
      const pids = new Set(this.opciones.pids());
      const nuestros = (await this.#pulso.flujos()).filter((f) => pids.has(f.pid));
      // When returning, it is moved even if already there: that way the desktop forgets it was pinned.
      const forzar = propio === null && intento === 0;
      const mal = nuestros.filter((f) => forzar || this.#indices.get(f.salida) !== destino);
      if (nuestros.length > 0) this.#devolver = false;
      if (mal.length === 0) return;
      for (const { indice } of mal) {
        await this.#pulso.mover(indice, destino).catch((error: unknown) => {
          registro.aviso('could not move the sound', error instanceof Error ? error.message : error);
        });
      }
      // PipeWire accepts the command and sometimes loses it (measured on 1.6): it is checked and repeated.
      await new Promise((listo) => setTimeout(listo, 200));
    }
  }

  async #leerSalidas(): Promise<void> {
    if (!this.#pulso) return;
    const { lista, indices, porDefecto } = await this.#pulso.salidas();
    this.#salidas = lista;
    this.#indices = indices;
    this.#porDefecto = porDefecto;
  }

  async #esperarNodo(): Promise<boolean> {
    for (let i = 0; i < 25; i++) {
      await this.#leerSalidas();
      if (this.#salidas.some((s) => s.nombre === NODO_ECUALIZADOR)) return true;
      if (!this.#filtro?.enMarcha) return false;
      await new Promise((listo) => setTimeout(listo, 80));
    }
    return false;
  }

  #seCayo(): void {
    // An occasional isolated crash does not use up the retries; several in a row do.
    if (Date.now() - this.#arranque > 60_000) this.#reintentos = 0;
    this.#reintentos += 1;
    registro.aviso('the equalizer closed by itself');
    this.#aplicada = null;
    this.#estadoFiltro = 'error';
    this.emitir('cambio', this.estado());
    if (this.#reintentos <= 3) setTimeout(() => void this.aplicar(), 1500 * this.#reintentos).unref();
  }

  #enFila(tarea: () => Promise<void>): Promise<void> {
    this.#turno = this.#turno
      .then(tarea)
      .catch((error: unknown) =>
        registro.aviso('could not set the output', error instanceof Error ? error.message : error),
      );
    return this.#turno;
  }
}
