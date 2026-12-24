import { interface as servicio } from '@jellybrick/dbus-next';

/**
 * Base for the interfaces katxi publishes on D-Bus.
 *
 * In @jellybrick/dbus-next 0.11.4 the constructor of `Interface` creates empty `$properties`, `$methods` and
 * `$signals` on every object, hiding those that `configureMembers` left on the class. They are removed so
 * that the good ones show.
 */
export abstract class InterfazDBus extends servicio.Interface {
  constructor(nombre: string) {
    super(nombre);
    for (const tapada of ['$properties', '$methods', '$signals']) Reflect.deleteProperty(this, tapada);
  }
}

export const anunciarCambios = (interfaz: InterfazDBus, cambios: Record<string, unknown>): void =>
  servicio.Interface.emitPropertiesChanged(interfaz, cambios);
