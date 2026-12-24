import { existsSync, mkdirSync, watch } from 'node:fs';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import type { EstadoCli, PeticionCli } from '@shared/cli';
import { describirEstado, idiomaCli, interpretar, sinKatxi } from '@shared/cli';
import { calcularRutas } from '../paths';
import { rutaSocket } from './socket-path';

/**
 * The terminal part. It does not use Electron: the launcher runs it as a Node program, which starts in a few
 * tenths of a second.
 */
const carpeta = calcularRutas(process.env).ejecucion;

type Fin = 'cerrada' | 'no-esta';

function hablar(peticion: PeticionCli, alRecibir: (linea: string) => void): Promise<Fin> {
  return new Promise((listo) => {
    const conexion = connect(rutaSocket(carpeta));
    let resto = '';
    let conectada = false;
    conexion.setEncoding('utf8');
    conexion.once('connect', () => {
      conectada = true;
      conexion.write(`${JSON.stringify(peticion)}\n`);
    });
    conexion.on('data', (texto: string) => {
      resto += texto;
      const lineas = resto.split('\n');
      resto = lineas.pop() ?? '';
      lineas.forEach(alRecibir);
    });
    conexion.on('error', () => conexion.destroy());
    conexion.once('close', () => listo(conectada ? 'cerrada' : 'no-esta'));
  });
}

/** Waits, at no cost, for katxi to open. */
function esperarKatxi(): Promise<void> {
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  return new Promise((listo) => {
    const vigilante = watch(carpeta, () => {
      vigilante.close();
      // A moment for the socket to start listening.
      setTimeout(listo, 150);
    });
  });
}

export async function ejecutarCli(argumentos: readonly string[], version: string): Promise<number> {
  const idioma = idiomaCli(process.env);
  const accion = interpretar(argumentos, version, idioma);
  if (!accion.peticion) {
    (accion.error ? process.stderr : process.stdout).write(`${accion.texto?.trimEnd() ?? ''}\n`);
    return accion.error ? 2 : 0;
  }
  const { peticion, json = false } = accion;
  // The terminal's folder is not katxi's: files travel with their full path.
  if (peticion.tipo === 'abrir' && existsSync(peticion.enlace)) peticion.enlace = resolve(peticion.enlace);
  if (peticion.tipo === 'estado') {
    const escribir = (estado: EstadoCli): void => {
      process.stdout.write(`${json ? JSON.stringify(estado) : describirEstado(estado, idioma)}\n`);
    };
    // If the reader (Waybar, `head`) goes away, it ends without complaint.
    process.stdout.on('error', () => process.exit(0));
    for (;;) {
      const fin = await hablar(peticion, (linea) => escribir(JSON.parse(linea) as EstadoCli));
      if (!peticion.seguir) {
        if (fin === 'no-esta') escribir(sinKatxi(idioma));
        return 0;
      }
      escribir(sinKatxi(idioma));
      await esperarKatxi();
    }
  }
  let codigo = 0;
  const fin = await hablar(peticion, (linea) => {
    const { error } = JSON.parse(linea) as { error?: string };
    if (!error) return;
    process.stderr.write(`katxi: ${error}\n`);
    codigo = 1;
  });
  if (fin === 'no-esta') {
    process.stderr.write(`${sinKatxi(idioma).tooltip}.\n`);
    return 1;
  }
  return codigo;
}
