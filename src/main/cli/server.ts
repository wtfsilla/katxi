import { rmSync } from 'node:fs';
import type { Server, Socket } from 'node:net';
import { createServer } from 'node:net';
import { z } from 'zod';
import type { PeticionCli } from '@shared/cli';
import { estadoCli } from '@shared/cli';
import { esquemaOrden } from '@shared/commands';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import { rutaSocket } from './socket-path';

const registro = crearRegistro('cli');
const LINEA_MAXIMA = 10_000;

const esquema: z.ZodType<PeticionCli> = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('orden'), orden: esquemaOrden }),
  z.object({ tipo: z.literal('estado'), seguir: z.boolean() }),
  z.object({ tipo: z.literal('mostrar') }),
  z.object({ tipo: z.literal('mini') }),
  z.object({ tipo: z.literal('salir') }),
  z.object({ tipo: z.literal('abrir'), enlace: z.string().max(3000) }),
]);

export interface AccionesCli {
  mostrar: () => void;
  mini: () => void;
  salir: () => void;
  /** Returns whether it was an Apple Music link or a music file. */
  abrir: (enlace: string) => boolean;
}

/**
 * Control from the terminal, through a socket in the session's runtime folder. Only its owner can read that
 * folder: no password is needed.
 */
export class ServidorCli {
  readonly #servidor: Server;
  readonly #seguidores = new Set<Socket>();
  readonly #ruta: string;
  readonly #cancelar: () => void;
  #ultima = '';

  constructor(
    carpeta: string,
    private readonly reproductor: Reproductor,
    private readonly acciones: AccionesCli,
  ) {
    this.#ruta = rutaSocket(carpeta);
    this.#servidor = createServer((cliente) => this.#atender(cliente));
    this.#servidor.on('error', (error) => registro.aviso('no terminal control', error));
    this.#cancelar = reproductor.al('estado', () => this.#difundir());
  }

  abrir(): void {
    // A socket left over from an abrupt exit would prevent opening the new one.
    rmSync(this.#ruta, { force: true });
    this.#servidor.listen(this.#ruta);
  }

  cerrar(): void {
    this.#cancelar();
    for (const cliente of this.#seguidores) cliente.destroy();
    this.#servidor.close();
  }

  #atender(cliente: Socket): void {
    let resto = '';
    cliente.setEncoding('utf8');
    cliente.on('error', () => cliente.destroy());
    cliente.on('close', () => this.#seguidores.delete(cliente));
    cliente.on('data', (texto: string) => {
      resto += texto;
      if (resto.length > LINEA_MAXIMA) {
        cliente.destroy();
        return;
      }
      const lineas = resto.split('\n');
      resto = lineas.pop() ?? '';
      for (const linea of lineas) this.#contestar(cliente, linea);
    });
  }

  #contestar(cliente: Socket, linea: string): void {
    let datos: unknown;
    try {
      datos = JSON.parse(linea);
    } catch {
      datos = null;
    }
    const leida = esquema.safeParse(datos);
    if (!leida.success) {
      cliente.end(`${JSON.stringify({ error: 'petición no válida' })}\n`);
      return;
    }
    const peticion = leida.data;
    if (peticion.tipo === 'estado') {
      cliente.write(`${this.#estado()}\n`);
      if (peticion.seguir) this.#seguidores.add(cliente);
      else cliente.end();
      return;
    }
    let bien = true;
    if (peticion.tipo === 'orden') this.reproductor.ejecutar(peticion.orden);
    else if (peticion.tipo === 'abrir') bien = this.acciones.abrir(peticion.enlace);
    else if (peticion.tipo === 'mostrar') this.acciones.mostrar();
    else if (peticion.tipo === 'mini') this.acciones.mini();
    cliente.end(
      `${JSON.stringify(bien ? { ok: true } : { error: 'no es un enlace de Apple Music ni un archivo de música' })}\n`,
    );
    if (peticion.tipo === 'salir') setImmediate(() => this.acciones.salir());
  }

  #estado(): string {
    return JSON.stringify(estadoCli(this.reproductor.estado));
  }

  /** Only when something shown changes, not because time goes by. */
  #difundir(): void {
    if (this.#seguidores.size === 0) return;
    const { position: _, percentage: __, ...visible } = estadoCli(this.reproductor.estado);
    const firma = JSON.stringify(visible);
    if (firma === this.#ultima) return;
    this.#ultima = firma;
    const linea = `${this.#estado()}\n`;
    for (const cliente of this.#seguidores) cliente.write(linea);
  }
}
