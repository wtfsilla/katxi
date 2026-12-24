import type { ChildProcess } from 'node:child_process';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { Emisor } from '../emitter';
import { crearRegistro } from '../log';

const registro = crearRegistro('pulse');
const ejecutar = promisify(execFile);
/** If PipeWire stops: it is checked after a second, and less and less often if it does not come back. */
const ESPERA_MINIMA_MS = 1000;
const ESPERA_MAXIMA_MS = 60_000;

export interface SalidaAudio {
  nombre: string;
  descripcion: string;
  idObjeto: string | null;
}

/** A sound being played and where it comes out. */
export interface Flujo {
  indice: number;
  pid: number;
  salida: number;
}

interface Crudo {
  index: number;
  name?: string;
  description?: string;
  sink?: number;
  properties?: Record<string, string | undefined>;
}

/**
 * Outputs and streams through `pactl`, which both PipeWire and PulseAudio understand. Changes arrive through
 * `pactl subscribe`: nothing is asked every so often.
 */
export class Pulso extends Emisor<{ flujo: undefined; salidas: undefined }> {
  #vigilante: ChildProcess | null = null;
  #cerrado = false;
  #reintento: NodeJS.Timeout | null = null;

  constructor(private readonly programa: string) {
    super();
  }

  async salidas(): Promise<{ lista: SalidaAudio[]; indices: Map<number, string>; porDefecto: string }> {
    const [crudas, defecto] = await Promise.all([this.#listar('sinks'), this.#pedir('get-default-sink')]);
    return {
      lista: crudas.map((s) => ({
        nombre: s.name ?? '',
        descripcion: s.description ?? s.name ?? '',
        idObjeto: s.properties?.['object.id'] ?? null,
      })),
      indices: new Map(crudas.map((s) => [s.index, s.name ?? ''])),
      porDefecto: defecto.trim(),
    };
  }

  async flujos(): Promise<Flujo[]> {
    return (await this.#listar('sink-inputs')).map((f) => ({
      indice: f.index,
      pid: Number(f.properties?.['application.process.id'] ?? 0),
      salida: f.sink ?? -1,
    }));
  }

  async mover(indice: number, salida: string): Promise<void> {
    await this.#pedir('move-sink-input', String(indice), salida);
  }

  vigilar(): void {
    if (this.#vigilante || this.#cerrado) return;
    const proceso = spawn(this.programa, ['subscribe'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, LC_ALL: 'C' },
    });
    this.#vigilante = proceso;
    proceso.stdout.setEncoding('utf8');
    proceso.stdout.on('data', (texto: string) => {
      if (/'new' on sink-input/.test(texto)) this.emitir('flujo', undefined);
      if (/on (sink|server) |'(new|remove)' on card/.test(texto)) this.emitir('salidas', undefined);
    });
    proceso.once('error', (error) => registro.aviso('cannot watch for sound changes', error));
    proceso.once('exit', () => {
      this.#vigilante = null;
      this.#volverAEscuchar(ESPERA_MINIMA_MS);
    });
  }

  /** PipeWire restarted: as soon as it answers, everything known about it must be read again. */
  #volverAEscuchar(espera: number): void {
    if (this.#cerrado) return;
    this.#reintento = setTimeout(() => {
      void this.#pedir('info').then(
        () => {
          this.vigilar();
          this.emitir('salidas', undefined);
        },
        () => this.#volverAEscuchar(Math.min(espera * 2, ESPERA_MAXIMA_MS)),
      );
    }, espera);
  }

  cerrar(): void {
    this.#cerrado = true;
    if (this.#reintento) clearTimeout(this.#reintento);
    this.#vigilante?.kill();
  }

  async #listar(que: 'sinks' | 'sink-inputs'): Promise<Crudo[]> {
    const datos: unknown = JSON.parse((await this.#pedir('--format=json', 'list', que)) || '[]');
    return Array.isArray(datos) ? (datos as Crudo[]) : [];
  }

  async #pedir(...argumentos: string[]): Promise<string> {
    const { stdout } = await ejecutar(this.programa, argumentos, {
      timeout: 4000,
      maxBuffer: 16_000_000,
      env: { ...process.env, LC_ALL: 'C' },
    });
    return stdout;
  }
}
