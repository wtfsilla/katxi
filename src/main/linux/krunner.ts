import type { Variant } from '@jellybrick/dbus-next';
import type { ModoAbrir, Resultado } from '@shared/search';
import type { Traductor } from '@shared/i18n/index';
import type { Bus } from './bus';
import { ID_APP, v } from './bus';
import { InterfazDBus } from './dbus-interface';

const RUTA = '/krunner';
const MINIMO_LETRAS = 3;
const MAXIMO = 6;
/** KRunner match type: "this could be it", below applications. */
const POSIBLE = 30;

export interface AccionesKrunner {
  traducir: () => Traductor;
  buscarLocal: (texto: string) => Promise<Resultado[]>;
  buscarApple: (texto: string) => Promise<Resultado[]>;
  abrir: (resultado: Resultado, modo: ModoAbrir) => void;
  /** File on disk for a cover, if it is already there or can be had right away. */
  caratula: (resultado: Resultado) => Promise<string | null>;
}

type Coincidencia = [string, string, string, number, number, Record<string, Variant>];

/**
 * Results in KRunner (Alt+Space in Plasma). KRunner sends every letter typed, so only the local library is
 * looked at; Apple is only asked if the search starts with "katxi".
 */
export class BuscadorKrunner extends InterfazDBus {
  readonly #ultimos = new Map<string, Resultado>();
  #turno = 0;

  constructor(private readonly acciones: AccionesKrunner) {
    super('org.kde.krunner1');
  }

  Actions(): [string, string, string][] {
    const t = this.acciones.traducir();
    return [
      ['siguiente', t('local.ponerSiguiente'), 'media-playlist-append'],
      ['final', t('local.ponerFinal'), 'media-playlist-append'],
    ];
  }

  async Match(consulta: string): Promise<Coincidencia[]> {
    const turno = ++this.#turno;
    const [, orden, resto = ''] = /^(katxi)?\s*(.*)$/i.exec(consulta.trim()) ?? [];
    const texto = resto.trim();
    if (texto.length < MINIMO_LETRAS) return [];
    const { buscarLocal, buscarApple, caratula } = this.acciones;
    const grupos = await Promise.all([buscarLocal(texto), orden ? buscarApple(texto) : []]);
    // Typing went on in the meantime: this answer is no longer of interest.
    if (turno !== this.#turno) return [];
    const resultados = grupos.flat().slice(0, orden ? MAXIMO * 2 : MAXIMO);
    this.#ultimos.clear();
    const t = this.acciones.traducir();
    return Promise.all(
      resultados.map(async (resultado, i): Promise<Coincidencia> => {
        const id = `${resultado.fuente}/${resultado.tipo}/${resultado.id}`;
        this.#ultimos.set(id, resultado);
        return [
          id,
          resultado.titulo,
          (await caratula(resultado)) ?? ID_APP,
          POSIBLE,
          (orden ? 0.9 : 0.6) - i * 0.01,
          {
            // A song title explains itself; for everything else, it says what it is.
            subtext: v(
              's',
              [resultado.tipo === 'cancion' ? '' : t(`buscar.tipo.${resultado.tipo}`), resultado.subtitulo]
                .filter(Boolean)
                .join(', '),
            ),
            category: v('s', 'katxi'),
            // An artist cannot be added to the queue.
            actions: v('as', resultado.tipo === 'artista' ? [] : ['siguiente', 'final']),
          },
        ];
      }),
    );
  }

  Run(id: string, accion: string): void {
    const resultado = this.#ultimos.get(id);
    if (!resultado) return;
    this.acciones.abrir(resultado, accion === 'siguiente' || accion === 'final' ? accion : 'reproducir');
  }

  Teardown(): void {
    this.#ultimos.clear();
  }

  async publicar(bus: Bus): Promise<void> {
    bus.conexion.export(RUTA, this);
    await bus.conexion.requestName(ID_APP, 0);
  }
}

BuscadorKrunner.configureMembers({
  methods: {
    Actions: { outSignature: 'a(sss)' },
    Match: { inSignature: 's', outSignature: 'a(sssida{sv})' },
    Run: { inSignature: 'ss' },
    Teardown: {},
  },
});
