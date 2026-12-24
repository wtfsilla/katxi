import type { AccionGlobal } from '@shared/shortcuts';
import type { ModoAbrir, Resultado } from '@shared/search';
import type { Traductor } from '@shared/i18n/index';
import type { Orden } from '@shared/commands';
import type { EstadoIntegracion } from '@shared/types';
import { ficheroDeCaratula } from '../covers';
import type { Configuracion } from '../configuration';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';
import type { AspectoSistema } from './appearance';
import { AtajosGlobales } from './global-shortcuts';
import { autoarranqueActivo } from './autostart';
import { Bandeja } from './tray';
import { Bus } from './bus';
import { Inhibidor } from './sleep-inhibitor';
import { BuscadorKrunner } from './krunner';
import { Mpris } from './mpris';
import { Notificaciones } from './notifications';
import { presentarse } from './portal';

const registro = crearRegistro('desktop');

export interface AccionesEscritorio {
  traducir: () => Traductor;
  ordenar: (orden: Orden) => void;
  mostrar: () => void;
  alternarVentana: () => void;
  ventanaDelante: () => boolean;
  abrir: (direccion: string) => void;
  buscar: (fuente: 'local' | 'apple', texto: string) => Promise<Resultado[]>;
  abrirResultado: (resultado: Resultado, modo: ModoAbrir) => void;
  salir: () => void;
}

/** Brings the desktop integration together. If one piece fails, the others go on. */
export class Escritorio {
  #bus: Bus | null = null;
  #mpris: Mpris | null = null;
  #notificaciones: Notificaciones | null = null;
  #bandeja: Bandeja | null = null;
  #inhibidor: Inhibidor | null = null;
  #atajos: AtajosGlobales | null = null;

  constructor(
    private readonly configuracion: Configuracion,
    private readonly reproductor: Reproductor,
    private readonly aspecto: AspectoSistema,
    private readonly acciones: AccionesEscritorio,
    private readonly esWayland: boolean,
  ) {}

  get bus(): Bus | null {
    return this.#bus;
  }

  get hayBandeja(): boolean {
    return this.#bandeja?.disponible ?? false;
  }

  async conectar(): Promise<void> {
    const { acciones, configuracion, reproductor } = this;
    const sistema = () => configuracion.actual.sistema;
    this.#bus = await Bus.conectar();
    const bus = this.#bus;

    this.#inhibidor = new Inhibidor(bus, reproductor, () => acciones.traducir()('sis.motivoSuspension'));
    this.#inhibidor.activar(sistema().evitarSuspension);
    this.#bandeja = new Bandeja(bus, reproductor, {
      traducir: acciones.traducir,
      icono: () => sistema().iconoBandeja,
      panelOscuro: () => this.aspecto.escritorioOscuro,
      ordenar: acciones.ordenar,
      alternarVentana: acciones.alternarVentana,
      salir: acciones.salir,
    });
    await intentar('bandeja', () => this.#bandeja?.crear());
    this.#atajos = new AtajosGlobales(bus, this.esWayland, (accion) => this.#ejecutarAtajo(accion));

    if (bus) {
      this.#mpris = new Mpris(bus, reproductor, acciones);
      await intentar('MPRIS', () => this.#mpris?.publicar());
      const krunner = new BuscadorKrunner({
        traducir: acciones.traducir,
        buscarLocal: (texto) => acciones.buscar('local', texto),
        buscarApple: (texto) => acciones.buscar('apple', texto),
        abrir: acciones.abrirResultado,
        caratula: ({ caratula }) => (caratula ? ficheroDeCaratula(caratula, 128) : Promise.resolve(null)),
      });
      await intentar('KRunner', () => krunner.publicar(bus));
      this.#notificaciones = new Notificaciones(bus, reproductor, {
        procede: () => sistema().notificaciones && (sistema().notificarConFoco || !acciones.ventanaDelante()),
        traducir: acciones.traducir,
        ordenar: acciones.ordenar,
        mostrar: acciones.mostrar,
      });
      await presentarse(bus);
      await intentar('aspecto', () => this.aspecto.conectar(bus));
    }
    this.aspecto.al('cambio', () => this.#bandeja?.refrescar());
    configuracion.al('cambio', ({ actual, anterior }) => {
      const a = actual.sistema;
      const b = anterior.sistema;
      if (a.evitarSuspension !== b.evitarSuspension) this.#inhibidor?.activar(a.evitarSuspension);
      if (a.iconoBandeja !== b.iconoBandeja || actual.idioma !== anterior.idioma) this.#bandeja?.refrescar();
      if (!a.notificaciones) this.#notificaciones?.retirar();
    });
    // Last of all: the desktop may show a dialog and wait for an answer.
    if (sistema().atajosGlobales) await intentar('atajos', () => this.#atajos?.activar(acciones.traducir()));
  }

  async ponerAtajosGlobales(activos: boolean): Promise<void> {
    if (activos) await this.#atajos?.activar(this.acciones.traducir());
    else await this.#atajos?.desactivar();
  }

  async estado(): Promise<EstadoIntegracion> {
    const capacidades = await this.#notificaciones?.leerCapacidades();
    return {
      mpris: this.#mpris !== null,
      bandeja: this.hayBandeja,
      notificaciones: !capacidades?.size ? 'no' : capacidades.has('actions') ? 'botones' : 'simples',
      atajos: this.#atajos?.estado ?? 'no-disponibles',
      suspension: this.#inhibidor?.metodo ?? 'chromium',
      autoarranque: autoarranqueActivo(),
    };
  }

  cerrar(): void {
    this.#inhibidor?.cerrar();
    this.#notificaciones?.cerrar();
    this.#mpris?.cerrar();
    this.#bandeja?.cerrar();
    void this.#atajos?.desactivar();
    this.aspecto.cerrar();
    // A moment for the last messages to go out.
    const bus = this.#bus;
    if (bus) setTimeout(() => bus.cerrar(), 50);
  }

  #ejecutarAtajo(accion: AccionGlobal): void {
    const { ordenar, alternarVentana } = this.acciones;
    if (accion === 'mostrar') alternarVentana();
    else if (accion === 'subir-volumen') ordenar({ tipo: 'volumen-relativo', delta: 0.05 });
    else if (accion === 'bajar-volumen') ordenar({ tipo: 'volumen-relativo', delta: -0.05 });
    else ordenar({ tipo: accion });
  }
}

async function intentar(nombre: string, tarea: () => unknown): Promise<void> {
  try {
    await tarea();
  } catch (error) {
    registro.error(`failed: ${nombre}`, error);
  }
}
