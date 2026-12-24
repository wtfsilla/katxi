import type { FSWatcher } from 'node:fs';
import { existsSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Emisor } from './emitter';

const NOMBRE = 'custom.css';
const MAXIMO = 200_000;

const GUIA = `/*
 * Your own katxi style. Applied when you save, without restarting.
 *
 * The colors come from these variables; change them and the whole interface changes:
 *   --fondo         window background       --texto         text
 *   --vista         lists and content       --texto-suave   secondary text
 *   --superficie    cards and buttons       --linea         lines
 *   --acento        accent                  --sobre-acento  text on the accent
 *   --positivo      success                 --negativo      errors
 *   --neutro        warnings                --radio         corner radius
 *
 * The mode is in <html data-modo="oscuro"> (dark) or "claro" (light).
 */

/*
:root[data-modo='oscuro'] {
  --fondo: #1a1b26;
  --vista: #16161e;
  --superficie: #24283b;
  --acento: #7aa2f7;
}
*/
`;

/** Watches `custom.css` in the configuration folder. */
export class EstiloPropio extends Emisor<{ cambio: string }> {
  readonly fichero: string;
  #vigilante: FSWatcher | null = null;
  #espera: NodeJS.Timeout | null = null;

  constructor(private readonly carpeta: string) {
    super();
    this.fichero = join(carpeta, NOMBRE);
  }

  vigilar(): void {
    try {
      // The folder is watched: many editors save by creating another file and renaming it.
      this.#vigilante = watch(this.carpeta, (_evento, nombre) => {
        if (nombre !== null && nombre !== NOMBRE) return;
        if (this.#espera) clearTimeout(this.#espera);
        this.#espera = setTimeout(() => this.emitir('cambio', this.leer()), 120);
      });
      this.#vigilante.on('error', () => this.#vigilante?.close());
    } catch {
      // Without watching, the style is applied on the next start.
    }
  }

  leer(): string {
    try {
      return existsSync(this.fichero) ? readFileSync(this.fichero, 'utf8').slice(0, MAXIMO) : '';
    } catch {
      return '';
    }
  }

  crearSiFalta(): string {
    if (!existsSync(this.fichero)) writeFileSync(this.fichero, GUIA);
    return this.fichero;
  }

  cerrar(): void {
    this.#vigilante?.close();
    if (this.#espera) clearTimeout(this.#espera);
  }
}
