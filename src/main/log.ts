import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { rutas } from './paths';

/**
 * Log to the console and to `~/.local/state/katxi/katxi.log`. It must never receive passwords, tokens or
 * addresses with parameters.
 */
export type Nivel = 'depurar' | 'info' | 'aviso' | 'error';

const ORDEN: Record<Nivel, number> = { depurar: 0, info: 1, aviso: 2, error: 3 };
const ETIQUETAS: Record<Nivel, string> = { depurar: 'DEBUG', info: 'INFO ', aviso: 'WARN ', error: 'ERROR' };
const TAMANO_MAXIMO = 1_000_000;
const minimo: Nivel = process.env['KATXI_DEBUG'] ? 'depurar' : 'info';

export const ficheroRegistro = join(rutas.estado, 'katxi.log');
let bytes = -1;

function rotar(): void {
  if (existsSync(ficheroRegistro)) renameSync(ficheroRegistro, `${ficheroRegistro}.1`);
  bytes = 0;
}

function describir(dato: unknown): string {
  if (dato instanceof Error) return dato.stack ?? dato.message;
  if (typeof dato === 'string') return dato;
  try {
    return JSON.stringify(dato);
  } catch {
    return String(dato);
  }
}

function escribir(nivel: Nivel, ambito: string, partes: unknown[]): void {
  if (ORDEN[nivel] < ORDEN[minimo] || process.env['KATXI_SILENCIO']) return;
  const linea = `${new Date().toISOString()} ${ETIQUETAS[nivel]} [${ambito}] ${partes.map(describir).join(' ')}\n`;
  if (nivel === 'error' || nivel === 'aviso') process.stderr.write(linea);
  else process.stdout.write(linea);
  try {
    if (bytes < 0) bytes = existsSync(ficheroRegistro) ? statSync(ficheroRegistro).size : 0;
    if (bytes > TAMANO_MAXIMO) rotar();
    appendFileSync(ficheroRegistro, linea, { mode: 0o600 });
    bytes += Buffer.byteLength(linea);
  } catch {
    // No permission or no space: the console is enough, and the app must not fall over a log.
  }
}

export interface Registro {
  depurar(...partes: unknown[]): void;
  info(...partes: unknown[]): void;
  aviso(...partes: unknown[]): void;
  error(...partes: unknown[]): void;
}

export function crearRegistro(ambito: string): Registro {
  return {
    depurar: (...p) => escribir('depurar', ambito, p),
    info: (...p) => escribir('info', ambito, p),
    aviso: (...p) => escribir('aviso', ambito, p),
    error: (...p) => escribir('error', ambito, p),
  };
}

/** Removes the parameters from an address before logging it: they may carry tokens. */
export function sinParametros(url: string): string {
  try {
    const partes = new URL(url);
    return `${partes.protocol}//${partes.host}${partes.pathname}`;
  } catch {
    return '(dirección no válida)';
  }
}
