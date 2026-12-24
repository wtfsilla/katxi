import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

/** Folders according to the XDG Base Directory specification. */
export interface Rutas {
  configuracion: string;
  datos: string;
  cache: string;
  /** Logs and dispensable state. */
  estado: string;
  /** Sockets and files that die with the session. */
  ejecucion: string;
}

export function calcularRutas(entorno: NodeJS.ProcessEnv, casa = homedir(), nombre = 'katxi'): Rutas {
  // The specification says to ignore relative paths.
  const base = (variable: string, defecto: string): string => {
    const valor = entorno[variable];
    return join(valor && isAbsolute(valor) ? valor : join(casa, defecto), nombre);
  };
  return {
    configuracion: base('XDG_CONFIG_HOME', '.config'),
    datos: base('XDG_DATA_HOME', '.local/share'),
    cache: base('XDG_CACHE_HOME', '.cache'),
    estado: base('XDG_STATE_HOME', '.local/state'),
    ejecucion: base('XDG_RUNTIME_DIR', '.cache/katxi-ejecucion'),
  };
}

export const rutas = calcularRutas(process.env);

export function crearCarpetas(): void {
  for (const carpeta of Object.values(rutas)) mkdirSync(carpeta, { recursive: true, mode: 0o700 });
}
