import type { MessageBus } from '@jellybrick/dbus-next';
import { Message, MessageFlag, MessageType, Variant, sessionBus } from '@jellybrick/dbus-next';
import { crearRegistro } from '../log';

const registro = crearRegistro('dbus');

/** The D-Bus names katxi uses to introduce itself. */
export const ID_APP = 'io.github.wtfsilla.katxi';

export interface Llamada {
  destino: string;
  ruta: string;
  interfaz: string;
  metodo: string;
  firma?: string;
  datos?: unknown[];
  /** Lets the bus start the service if it is not running. */
  arrancar?: boolean;
  limiteMs?: number;
}

interface Filtro {
  interfaz: string;
  senal: string;
  ruta?: string;
  /** First argument, so that the bus does not send what is of no interest. */
  arg0?: string;
}

/**
 * Connection to the session bus. Everything is asynchronous and time-limited: a hung desktop service cannot
 * freeze katxi.
 */
export class Bus {
  readonly #filtros = new Map<Filtro, (datos: unknown[], remitente: string) => void>();

  private constructor(readonly conexion: MessageBus) {
    conexion.on('error' as 'message', (error: unknown) => registro.aviso('bus error', error));
    conexion.on('message', (mensaje) => this.#repartir(mensaje));
  }

  /** Returns null if there is no session bus (containers, `su`…): the integration is lost, not the app. */
  static async conectar(limiteMs = 3000): Promise<Bus | null> {
    try {
      const conexion = sessionBus();
      const lista = new Promise<true>((listo, fallo) => {
        conexion.once('connect', () => listo(true));
        conexion.once('error' as 'connect', (error?: unknown) => fallo(error));
      });
      await conLimite(lista, limiteMs);
      return new Bus(conexion);
    } catch (error) {
      registro.aviso('no session bus: no MPRIS, notifications or portal', error);
      return null;
    }
  }

  /** Unique name of this connection (`:1.23`). */
  get nombre(): string {
    return this.conexion.name ?? '';
  }

  async llamar(llamada: Llamada): Promise<unknown[]> {
    const mensaje = new Message({
      type: MessageType.METHOD_CALL,
      destination: llamada.destino,
      path: llamada.ruta,
      interface: llamada.interfaz,
      member: llamada.metodo,
      signature: llamada.firma ?? '',
      body: llamada.datos ?? [],
      flags: llamada.arrancar ? 0 : MessageFlag.NO_AUTO_START,
    });
    const respuesta = await conLimite(this.conexion.call(mensaje), llamada.limiteMs ?? 3000);
    return respuesta?.body ?? [];
  }

  async tieneDueno(nombre: string): Promise<boolean> {
    try {
      const [si] = await this.llamar({
        ...DBUS,
        metodo: 'NameHasOwner',
        firma: 's',
        datos: [nombre],
      });
      return si === true;
    } catch {
      return false;
    }
  }

  /** Tells when a service appears or disappears. */
  alCambiarDueno(nombre: string, funcion: (presente: boolean) => void): () => void {
    return this.alSenal(
      { interfaz: 'org.freedesktop.DBus', senal: 'NameOwnerChanged', arg0: nombre },
      ([, , nuevo]) => funcion(nuevo !== ''),
    );
  }

  alSenal(filtro: Filtro, funcion: (datos: unknown[], remitente: string) => void): () => void {
    this.#filtros.set(filtro, funcion);
    const regla = reglaDe(filtro);
    void this.llamar({ ...DBUS, metodo: 'AddMatch', firma: 's', datos: [regla] }).catch((error: unknown) =>
      registro.aviso(`could not listen to ${filtro.senal}`, error),
    );
    return () => {
      if (!this.#filtros.delete(filtro)) return;
      void this.llamar({ ...DBUS, metodo: 'RemoveMatch', firma: 's', datos: [regla] }).catch(() => {});
    };
  }

  cerrar(): void {
    this.#filtros.clear();
    this.conexion.disconnect();
    // `disconnect` only closes the writing half; without this the process does not end.
    const interno = this.conexion as unknown as { _connection?: { stream?: { destroy?: () => void } } };
    interno._connection?.stream?.destroy?.();
  }

  #repartir(mensaje: Message): void {
    if (mensaje.type !== MessageType.SIGNAL) return;
    for (const [filtro, funcion] of this.#filtros) {
      if (
        filtro.senal === mensaje.member &&
        filtro.interfaz === mensaje.interface &&
        (filtro.ruta === undefined || filtro.ruta === mensaje.path) &&
        (filtro.arg0 === undefined || filtro.arg0 === mensaje.body[0])
      ) {
        funcion(mensaje.body, mensaje.sender);
      }
    }
  }
}

const DBUS = {
  destino: 'org.freedesktop.DBus',
  ruta: '/org/freedesktop/DBus',
  interfaz: 'org.freedesktop.DBus',
} as const;

function reglaDe({ interfaz, senal, ruta, arg0 }: Filtro): string {
  return [
    `type='signal'`,
    `interface='${interfaz}'`,
    `member='${senal}'`,
    ...(ruta ? [`path='${ruta}'`] : []),
    ...(arg0 ? [`arg0='${arg0}'`] : []),
  ].join(',');
}

async function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_, fallo) => {
    reloj = setTimeout(() => fallo(new Error(`no answer in ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(reloj);
  }
}

/** Shortcut to build variants: `v('s', 'hello')`. */
export const v = <T>(firma: string, valor: T): Variant<T> => new Variant(firma, valor);

/** Removes `Variant` wrappers, nested ones too. */
export function desenvolver(valor: unknown): unknown {
  return valor instanceof Variant ? desenvolver(valor.value) : valor;
}
