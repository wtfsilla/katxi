import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CambioConfig, Config } from '@shared/config';
import { combinarConfig, esquemaConfig } from '@shared/config';
import { Emisor } from './emitter';
import { crearRegistro } from './log';

const registro = crearRegistro('config');

interface Eventos {
  cambio: { actual: Config; anterior: Config };
}

/** Settings in `config.json`, readable and editable by hand. */
export class Configuracion extends Emisor<Eventos> {
  readonly #fichero: string;
  #actual: Config;
  #pendiente: NodeJS.Timeout | null = null;

  constructor(carpeta: string) {
    super();
    this.#fichero = join(carpeta, 'config.json');
    this.#actual = this.#leer();
  }

  get actual(): Config {
    return this.#actual;
  }

  cambiar(cambio: CambioConfig): Config {
    const anterior = this.#actual;
    const nueva = combinarConfig(anterior, cambio);
    if (nueva === anterior) return anterior;
    this.#actual = nueva;
    // The volume changes many times per second: writes are grouped.
    this.#pendiente ??= setTimeout(() => this.guardar(), 400);
    this.emitir('cambio', { actual: nueva, anterior });
    return nueva;
  }

  guardar(): void {
    if (this.#pendiente) clearTimeout(this.#pendiente);
    this.#pendiente = null;
    try {
      // Writing separately and renaming avoids leaving the file half done.
      const temporal = `${this.#fichero}.tmp`;
      writeFileSync(temporal, `${JSON.stringify(this.#actual, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporal, this.#fichero);
    } catch (error) {
      registro.error('could not save the settings', error);
    }
  }

  #leer(): Config {
    if (!existsSync(this.#fichero)) return esquemaConfig.parse({});
    try {
      return esquemaConfig.parse(JSON.parse(readFileSync(this.#fichero, 'utf8')));
    } catch (error) {
      const copia = `${this.#fichero}.estropeado`;
      registro.aviso(`config.json cannot be understood; kept as ${copia}, starting afresh`, error);
      try {
        renameSync(this.#fichero, copia);
      } catch {
        // If it cannot even be set aside, it will be overwritten on saving.
      }
      return esquemaConfig.parse({});
    }
  }
}
