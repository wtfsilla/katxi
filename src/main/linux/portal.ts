import { randomBytes } from 'node:crypto';
import type { Variant } from '@jellybrick/dbus-next';
import { crearRegistro } from '../log';
import type { Bus } from './bus';
import { ID_APP, desenvolver, v } from './bus';

export const PORTAL = {
  destino: 'org.freedesktop.portal.Desktop',
  ruta: '/org/freedesktop/portal/desktop',
} as const;

const registro = crearRegistro('portal');

export const ficha = (): string => `katxi_${randomBytes(6).toString('hex')}`;

/**
 * Introduces itself to the portal with its identifier. Apps outside Flatpak have no other way to say who they
 * are, and GNOME rejects shortcuts from anonymous ones.
 */
export async function presentarse(bus: Bus): Promise<void> {
  await bus
    .llamar({
      ...PORTAL,
      interfaz: 'org.freedesktop.host.portal.Registry',
      metodo: 'Register',
      firma: 'sa{sv}',
      datos: [ID_APP, {}],
      arrancar: true,
      limiteMs: 8000,
    })
    // Portals older than 1.19, or without the .desktop installed: it goes on unidentified.
    .catch((error: unknown) => registro.aviso('the portal does not recognize katxi', String(error)));
}

/** Version of a portal interface, or 0 if it does not exist. */
export async function versionPortal(bus: Bus, interfaz: string): Promise<number> {
  try {
    const [valor] = await bus.llamar({
      ...PORTAL,
      interfaz: 'org.freedesktop.DBus.Properties',
      metodo: 'Get',
      firma: 'ss',
      datos: [interfaz, 'version'],
      arrancar: true,
      limiteMs: 8000,
    });
    return Number(desenvolver(valor)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Makes one of those requests that answer later with the `Response` signal (because they may show a dialog).
 * Returns null if rejected.
 */
export async function pedirAlPortal(
  bus: Bus,
  interfaz: string,
  metodo: string,
  firma: string,
  datos: (opciones: Record<string, Variant>) => unknown[],
  limiteMs = 120_000,
): Promise<Record<string, unknown> | null> {
  const token = ficha();
  const remitente = bus.nombre.replace(/^:/, '').replaceAll('.', '_');
  const ruta = `/org/freedesktop/portal/desktop/request/${remitente}/${token}`;
  // It listens before asking: the answer may come right away.
  let cancelar = (): void => {};
  let reloj: NodeJS.Timeout | undefined;
  const respuesta = new Promise<Record<string, unknown> | null>((listo) => {
    cancelar = bus.alSenal(
      { interfaz: 'org.freedesktop.portal.Request', senal: 'Response', ruta },
      ([codigo, resultado]) => {
        const valores = Object.entries((resultado ?? {}) as Record<string, unknown>);
        listo(codigo === 0 ? Object.fromEntries(valores.map(([k, x]) => [k, desenvolver(x)])) : null);
      },
    );
    reloj = setTimeout(() => listo(null), limiteMs);
  });
  try {
    await bus.llamar({
      ...PORTAL,
      interfaz,
      metodo,
      firma,
      datos: datos({ handle_token: v('s', token) }),
      arrancar: true,
      limiteMs: 10_000,
    });
    return await respuesta;
  } finally {
    cancelar();
    clearTimeout(reloj);
  }
}
