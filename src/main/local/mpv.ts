import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import type { Duplex } from 'node:stream';
import { Emisor } from '../emitter';
import { crearRegistro } from '../log';

const registro = crearRegistro('mpv');
const LIMITE_MS = 5000;

export interface EventoMpv {
  event: string;
  name?: string;
  data?: unknown;
  reason?: string;
  file_error?: string;
  playlist_entry_id?: number;
}

/** Looks for a program in the PATH, as the terminal would. */
export function buscarPrograma(nombre: string, camino = process.env['PATH'] ?? ''): string | null {
  for (const carpeta of camino.split(delimiter)) {
    if (!isAbsolute(carpeta)) continue;
    const candidato = join(carpeta, nombre);
    try {
      accessSync(candidato, constants.X_OK);
      return candidato;
    } catch {
      // On to the next folder.
    }
  }
  return null;
}

const ARGUMENTOS = [
  '--idle=yes',
  // Neither the person's settings nor their scripts: `mpv-mpris`, for example, would bring up a second player
  // in the panel.
  '--no-config',
  '--load-scripts=no',
  '--no-video',
  '--audio-display=no',
  '--no-terminal',
  '--input-default-bindings=no',
  '--ao=pipewire,pulse,alsa,',
  '--audio-client-name=katxi',
  '--title=katxi',
  // Joins songs of the same format without a gap; if it changes, it reopens the output at the original rate
  // instead of resampling.
  '--gapless-audio=weak',
  '--prefetch-playlist=yes',
  '--volume-max=100',
  '--pause=yes',
];

/**
 * An mpv without a window, spoken to in JSON. The connection is an inherited descriptor: if katxi dies, in
 * whatever way, mpv notices and closes by itself.
 */
export class Mpv extends Emisor<{ evento: EventoMpv; salida: undefined }> {
  readonly #proceso: ChildProcess;
  readonly #canal: Duplex;
  readonly #pendientes = new Map<number, { listo: (dato: unknown) => void; fallo: (error: Error) => void }>();
  #contador = 0;
  #resto = '';
  #cerrado = false;

  constructor(programa: string, argumentos: readonly string[] = []) {
    super();
    this.#proceso = spawn(programa, [...ARGUMENTOS, '--input-ipc-client=fd://3', ...argumentos], {
      stdio: ['ignore', 'ignore', 'pipe', 'pipe'],
    });
    this.#canal = this.#proceso.stdio[3] as Duplex;
    this.#canal.setEncoding('utf8');
    this.#canal.on('data', (texto: string) => this.#recibir(texto));
    this.#canal.on('error', () => this.#terminar());
    this.#proceso.stderr?.on('data', (texto: Buffer) => registro.aviso(texto.toString().trim()));
    this.#proceso.once('error', (error) => {
      registro.error('does not start', error);
      this.#terminar();
    });
    this.#proceso.once('exit', () => this.#terminar());
  }

  get vivo(): boolean {
    return !this.#cerrado;
  }

  ordenar(...orden: (string | number | boolean)[]): Promise<unknown> {
    if (this.#cerrado) return Promise.reject(new Error('mpv is not running'));
    this.#contador += 1;
    const numero = this.#contador;
    return new Promise((listo, fallo) => {
      const reloj = setTimeout(() => {
        this.#pendientes.delete(numero);
        fallo(new Error(`mpv did not answer ${String(orden[0])}`));
      }, LIMITE_MS);
      this.#pendientes.set(numero, {
        listo: (dato) => {
          clearTimeout(reloj);
          listo(dato);
        },
        fallo: (error) => {
          clearTimeout(reloj);
          fallo(error);
        },
      });
      this.#canal.write(`${JSON.stringify({ command: orden, request_id: numero })}\n`);
    });
  }

  poner(propiedad: string, valor: string | number | boolean): Promise<unknown> {
    return this.ordenar('set_property', propiedad, valor);
  }

  async leer<T>(propiedad: string): Promise<T | null> {
    return (await this.ordenar('get_property', propiedad).catch(() => null)) as T | null;
  }

  cerrar(): void {
    if (this.#cerrado) return;
    this.#canal.end();
    this.#terminar();
  }

  #recibir(texto: string): void {
    this.#resto += texto;
    const lineas = this.#resto.split('\n');
    this.#resto = lineas.pop() ?? '';
    for (const linea of lineas) {
      if (!linea) continue;
      let mensaje: EventoMpv & { request_id?: number; error?: string };
      try {
        mensaje = JSON.parse(linea) as typeof mensaje;
      } catch {
        continue;
      }
      if (mensaje.event) {
        this.emitir('evento', mensaje);
        continue;
      }
      const pendiente = this.#pendientes.get(mensaje.request_id ?? -1);
      this.#pendientes.delete(mensaje.request_id ?? -1);
      if (mensaje.error === 'success') pendiente?.listo(mensaje.data);
      else pendiente?.fallo(new Error(mensaje.error ?? 'unknown error'));
    }
  }

  #terminar(): void {
    if (this.#cerrado) return;
    this.#cerrado = true;
    for (const { fallo } of this.#pendientes.values()) fallo(new Error('mpv closed'));
    this.#pendientes.clear();
    this.#canal.destroy();
    this.emitir('salida', undefined);
  }
}
