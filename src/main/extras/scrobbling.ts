import type { BaseDatos } from '../database';
import { Emisor } from '../emitter';
import { crearRegistro } from '../log';
import type { Oyente } from './listener';
import type { Apunte, ServicioEscuchas } from './service';
import { apunteDe } from './service';

const registro = crearRegistro('scrobbling');
/** Waits between retries without a network: one minute, five, half an hour. */
const ESPERAS_MS = [60_000, 5 * 60_000, 30 * 60_000];

/**
 * Records listens on each active service. Everything goes through a queue on disk: without a connection, or
 * if katxi closes halfway, it is sent later with its original time.
 */
export class Scrobbling extends Emisor<{ caducada: ServicioEscuchas['nombre']; pendientes: undefined }> {
  readonly #enviando = new Set<string>();
  #reintento: NodeJS.Timeout | null = null;
  #fallos = 0;
  readonly #cancelar: (() => void)[];

  constructor(
    private readonly db: BaseDatos,
    private readonly servicios: readonly ServicioEscuchas[],
    private readonly activo: (nombre: ServicioEscuchas['nombre']) => boolean,
    oyente: Oyente,
  ) {
    super();
    this.#cancelar = [
      oyente.al('suena', ({ pista, inicio }) => {
        if (pista.fuente !== 'simulada' && pista.artista) void this.#anunciar(apunteDe(pista, inicio));
      }),
      oyente.al('escuchada', ({ pista, inicio }) => {
        if (pista.fuente !== 'simulada' && pista.artista) this.apuntar(apunteDe(pista, inicio));
      }),
    ];
  }

  pendientes(servicio: ServicioEscuchas['nombre']): number {
    return (
      this.db.una<{ n: number }>('SELECT count(*) AS n FROM envios WHERE servicio = ?', servicio)?.n ?? 0
    );
  }

  apuntar(apunte: Apunte): void {
    for (const { nombre } of this.servicios.filter((s) => this.activo(s.nombre))) {
      this.db.ejecutar('INSERT INTO envios (servicio, datos) VALUES (?, ?)', nombre, JSON.stringify(apunte));
    }
    void this.vaciar();
  }

  /** Forgets what is pending when an account is disconnected: it belonged to that account. */
  olvidar(servicio: ServicioEscuchas['nombre']): void {
    this.db.ejecutar('DELETE FROM envios WHERE servicio = ?', servicio);
  }

  /** Sends whatever is in the queue. */
  async vaciar(): Promise<void> {
    const resultados = await Promise.all(this.servicios.map((s) => this.#vaciarServicio(s)));
    if (this.#reintento) clearTimeout(this.#reintento);
    this.#reintento = null;
    if (resultados.every(Boolean)) {
      this.#fallos = 0;
      return;
    }
    const espera = ESPERAS_MS[Math.min(this.#fallos, ESPERAS_MS.length - 1)] ?? 60_000;
    this.#fallos += 1;
    this.#reintento = setTimeout(() => void this.vaciar(), espera);
    this.#reintento.unref?.();
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    if (this.#reintento) clearTimeout(this.#reintento);
  }

  async #anunciar(apunte: Apunte): Promise<void> {
    for (const servicio of this.servicios) {
      if (!this.activo(servicio.nombre) || !(await servicio.listo())) continue;
      // "Now playing" is not saved: in a while it would be a lie.
      await servicio.sonando(apunte).catch((error: unknown) => {
        registro.depurar(`${servicio.nombre}: no se pudo anunciar`, String(error));
      });
    }
  }

  /** Returns `false` if something was left unsent because of a passing failure. */
  async #vaciarServicio(servicio: ServicioEscuchas): Promise<boolean> {
    const { nombre, maximo } = servicio;
    if (this.#enviando.has(nombre) || !this.activo(nombre) || !(await servicio.listo())) return true;
    this.#enviando.add(nombre);
    let cuantas = maximo;
    try {
      for (;;) {
        const filas = this.db.todas<{ id: number; datos: string }>(
          'SELECT id, datos FROM envios WHERE servicio = ? ORDER BY id LIMIT ?',
          nombre,
          cuantas,
        );
        const ultima = filas.at(-1);
        if (!ultima) return true;
        const resultado = await servicio.enviar(filas.map((f) => JSON.parse(f.datos) as Apunte));
        if (resultado === 'reintentar') return false;
        if (resultado === 'sesion-caducada') {
          registro.aviso(`${nombre}: the session is no longer valid`);
          this.emitir('caducada', nombre);
          return true;
        }
        // Perhaps only one is wrong and the whole batch is rejected: one by one, only that one is lost.
        if (resultado === 'rechazado' && filas.length > 1) {
          cuantas = 1;
          continue;
        }
        if (resultado === 'rechazado') registro.aviso(`${nombre} rejected ${filas.length} listens`);
        else registro.info(`${nombre}: ${filas.length} listens sent`);
        this.db.ejecutar('DELETE FROM envios WHERE servicio = ? AND id <= ?', nombre, ultima.id);
        this.emitir('pendientes', undefined);
      }
    } finally {
      this.#enviando.delete(nombre);
    }
  }
}
