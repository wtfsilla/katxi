import type { Config } from '@shared/config';
import type { EstadoExtras, Mensaje, Pista } from '@shared/types';
import { DISCORD_APLICACION } from '@shared/types';
import { BaseDatos } from '../database';
import type { Configuracion } from '../configuration';
import { Emisor } from '../emitter';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import { Discord } from './discord';
import { HistorialEscuchas } from './statistics';
import { sembrarHistorial } from './demo-history';
import { Lastfm } from './lastfm';
import { Listenbrainz } from './listenbrainz';
import { Oyente } from './listener';
import { Scrobbling } from './scrobbling';
import type { NombreSecreto, Secretos } from './secrets';
import type { PedirHttp } from './service';

const registro = crearRegistro('extras');

export interface OpcionesExtras {
  configuracion: Configuracion;
  db: BaseDatos;
  reproductor: Reproductor;
  secretos: Secretos;
  pedir: PedirHttp;
  version: string;
  /** `$XDG_RUNTIME_DIR`, where Discord leaves its connection. */
  carpetaEjecucion: string;
  abrirNavegador: (url: string) => void;
  /** Demo mode: the history is made up and not saved. */
  demo?: readonly Pista[] | undefined;
  /** Fake servers for the tests. */
  bases?: { lastfm?: string | undefined; listenbrainz?: string | undefined };
}

/** Half-typed ones do not count: Discord's have 17 to 20 digits. */
const idDiscord = (propio: string): string =>
  [propio, DISCORD_APLICACION].find((id) => /^\d{17,20}$/.test(id)) ?? '';

/** Brings the optional services together. They all listen to the same listener. */
export class Extras extends Emisor<{ cambio: EstadoExtras; mensaje: Mensaje }> {
  readonly historial: HistorialEscuchas;
  readonly #oyente: Oyente;
  readonly #lastfm: Lastfm;
  readonly #listenbrainz: Listenbrainz;
  readonly #scrobbling: Scrobbling;
  readonly #discord: Discord;
  #ficha: string | null = null;

  constructor(private readonly opciones: OpcionesExtras) {
    super();
    const { configuracion, reproductor, secretos, pedir, version, bases, demo } = opciones;
    const db = demo ? new BaseDatos(':memory:') : opciones.db;
    const extras = (): Config['extras'] => configuracion.actual.extras;
    this.#oyente = new Oyente(reproductor);
    this.historial = new HistorialEscuchas(db, this.#oyente, () => extras().estadisticas);
    if (demo) db.transaccion(() => sembrarHistorial(this.historial, demo));
    this.#lastfm = new Lastfm(secretos, pedir, bases?.lastfm);
    this.#listenbrainz = new Listenbrainz(secretos, pedir, version, bases?.listenbrainz);
    this.#scrobbling = new Scrobbling(
      db,
      [this.#lastfm, this.#listenbrainz],
      (nombre) => extras()[nombre],
      this.#oyente,
    );
    this.#scrobbling.al('pendientes', () => this.#avisar());
    this.#scrobbling.al('caducada', (servicio) => {
      configuracion.cambiar({ extras: { [servicio]: false } });
      this.emitir('mensaje', { tipo: 'aviso', clave: `extras.${servicio}.caducada` });
      this.#avisar();
    });
    this.#discord = new Discord(reproductor, {
      config: () => ({
        activo: extras().discord,
        idAplicacion: idDiscord(extras().discordAplicacion),
        conBoton: extras().discordBoton,
        muestra: extras().discordMuestra,
      }),
      carpeta: opciones.carpetaEjecucion,
      alCambiar: () => this.#avisar(),
    });
  }

  estado(): EstadoExtras {
    const { secretos } = this.opciones;
    return {
      lastfm: {
        claves: secretos.tiene('lastfm-clave'),
        conectado: secretos.tiene('lastfm-sesion'),
        pendientes: this.#scrobbling.pendientes('lastfm'),
      },
      listenbrainz: {
        conectado: secretos.tiene('listenbrainz-token'),
        pendientes: this.#scrobbling.pendientes('listenbrainz'),
      },
      discord: this.#discord.estado,
    };
  }

  /** What was left unsent last time. */
  iniciar(): void {
    void this.#scrobbling.vaciar();
    this.#discord.aplicar();
  }

  alCambiarConfig(actual: Config['extras'], anterior: Config['extras']): void {
    if (
      actual.discord !== anterior.discord ||
      actual.discordAplicacion !== anterior.discordAplicacion ||
      actual.discordBoton !== anterior.discordBoton ||
      actual.discordMuestra !== anterior.discordMuestra
    ) {
      this.#discord.aplicar();
    }
    if (actual.lastfm || actual.listenbrainz) void this.#scrobbling.vaciar();
  }

  async conectarLastfm(
    clave: string,
    secreto: string,
  ): Promise<'esperando' | 'clave-no-valida' | 'sin-red' | 'sin-cartera'> {
    if (!(await this.#guardar({ 'lastfm-clave': clave, 'lastfm-secreto': secreto }))) return 'sin-cartera';
    try {
      const { ficha, direccion } = await this.#lastfm.pedirPermiso();
      this.#ficha = ficha;
      this.opciones.abrirNavegador(direccion);
      return 'esperando';
    } catch (error) {
      registro.aviso('Last.fm did not grant permission', String(error));
      // An error with a code comes from the API: the keys are wrong. Anything else is the network.
      return error instanceof Error && 'codigo' in error ? 'clave-no-valida' : 'sin-red';
    } finally {
      this.#avisar();
    }
  }

  async completarLastfm(): Promise<'conectado' | 'esperando' | 'error'> {
    if (!this.#ficha) return 'error';
    try {
      const usuario = await this.#lastfm.completar(this.#ficha);
      if (usuario === null) return 'esperando';
      this.#ficha = null;
      this.opciones.configuracion.cambiar({ extras: { lastfm: true, lastfmUsuario: usuario } });
      this.#avisar();
      return 'conectado';
    } catch (error) {
      registro.aviso('Last.fm did not complete the connection', String(error));
      return 'error';
    }
  }

  async desconectarLastfm(): Promise<void> {
    await this.opciones.secretos.guardar('lastfm-sesion', null);
    this.#scrobbling.olvidar('lastfm');
    this.opciones.configuracion.cambiar({ extras: { lastfm: false, lastfmUsuario: '' } });
    this.#avisar();
  }

  async conectarListenbrainz(
    token: string,
  ): Promise<'conectado' | 'clave-no-valida' | 'sin-red' | 'sin-cartera'> {
    try {
      const usuario = await this.#listenbrainz.validar(token);
      if (usuario === null) return 'clave-no-valida';
      if (!(await this.#guardar({ 'listenbrainz-token': token }))) return 'sin-cartera';
      this.opciones.configuracion.cambiar({ extras: { listenbrainz: true, listenbrainzUsuario: usuario } });
      this.#avisar();
      return 'conectado';
    } catch (error) {
      registro.aviso('ListenBrainz did not answer', String(error));
      return 'sin-red';
    }
  }

  async desconectarListenbrainz(): Promise<void> {
    await this.opciones.secretos.guardar('listenbrainz-token', null);
    this.#scrobbling.olvidar('listenbrainz');
    this.opciones.configuracion.cambiar({ extras: { listenbrainz: false, listenbrainzUsuario: '' } });
    this.#avisar();
  }

  cerrar(): void {
    this.#oyente.cerrar();
    this.historial.cerrar();
    this.#scrobbling.cerrar();
    this.#discord.cerrar();
  }

  /** The desktop's wallet may be locked, or its password prompt cancelled. */
  async #guardar(claves: Partial<Record<NombreSecreto, string>>): Promise<boolean> {
    try {
      for (const [nombre, valor] of Object.entries(claves)) {
        await this.opciones.secretos.guardar(nombre as NombreSecreto, valor);
      }
      return true;
    } catch (error) {
      registro.error('could not save the keys in the wallet', error);
      return false;
    }
  }

  #avisar(): void {
    this.emitir('cambio', this.estado());
  }
}
