import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { safeStorage } from 'electron';
import { crearRegistro } from '../log';

const registro = crearRegistro('secrets');

export type NombreSecreto = 'lastfm-clave' | 'lastfm-secreto' | 'lastfm-sesion' | 'listenbrainz-token';

/**
 * Service keys, encrypted with the desktop's wallet (KWallet or the GNOME keyring) and kept out of
 * `config.json`, which is easy to share by accident.
 */
export class Secretos {
  readonly #fichero: string;
  #datos: Partial<Record<NombreSecreto, string>>;
  /** Already decrypted: the wallet is only opened once, and only if something is stored. */
  readonly #abiertos = new Map<NombreSecreto, string>();

  constructor(carpeta: string) {
    this.#fichero = join(carpeta, 'secretos.json');
    this.#datos = this.#leer();
  }

  tiene(nombre: NombreSecreto): boolean {
    return this.#datos[nombre] !== undefined;
  }

  async obtener(nombre: NombreSecreto): Promise<string | null> {
    const abierto = this.#abiertos.get(nombre);
    if (abierto !== undefined) return abierto;
    const guardado = this.#datos[nombre];
    if (!guardado) return null;
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(guardado, 'base64'));
      this.#abiertos.set(nombre, result);
      return result;
    } catch (error) {
      registro.error(`could not read "${nombre}": has the desktop wallet changed?`, error);
      return null;
    }
  }

  async guardar(nombre: NombreSecreto, valor: string | null): Promise<void> {
    if (valor) {
      this.#abiertos.set(nombre, valor);
      this.#datos[nombre] = (await safeStorage.encryptStringAsync(valor)).toString('base64');
    } else {
      this.#abiertos.delete(nombre);
      const { [nombre]: _, ...resto } = this.#datos;
      this.#datos = resto;
    }
    const temporal = `${this.#fichero}.tmp`;
    writeFileSync(temporal, JSON.stringify(this.#datos), { mode: 0o600 });
    renameSync(temporal, this.#fichero);
  }

  #leer(): Partial<Record<NombreSecreto, string>> {
    try {
      return existsSync(this.#fichero)
        ? (JSON.parse(readFileSync(this.#fichero, 'utf8')) as Partial<Record<NombreSecreto, string>>)
        : {};
    } catch {
      return {};
    }
  }
}
