import type { ModoAbrir, Resultado } from '@shared/search';
import { coincide } from '@shared/search';
import type { Capacidades, ModoRepetir, Pista } from '@shared/types';
import type { EstadoFuente } from './source';
import { Fuente } from './source';
import { ListaReproduccion } from './play-queue';
import { PISTAS_SIMULADAS } from './demo-tracks';

/**
 * Fake source: made-up songs and a clock. It is for trying the whole app without an account, a network or a
 * sound card. It makes no sound.
 */
export class FuenteSimulada extends Fuente {
  readonly id = 'simulada';
  readonly #lista: ListaReproduccion;
  #final: NodeJS.Timeout | null = null;
  readonly #favoritas = new Set<string>();

  constructor(
    private readonly pistas: readonly Pista[] = PISTAS_SIMULADAS,
    azar?: () => number,
  ) {
    super();
    this.#lista = new ListaReproduccion(azar);
    this.#lista.poner(pistas);
    this.#publicarCola();
    this.actualizar({
      estado: 'pausado',
      pista: this.#lista.actual?.pista ?? null,
      marca: Date.now(),
      capacidades: this.#capacidades(),
    });
  }

  reproducir(): void {
    if (this.estado.estado === 'reproduciendo' || !this.estado.pista) return;
    this.actualizar({ estado: 'reproduciendo', marca: Date.now() });
    this.#programarFinal();
  }

  pausar(): void {
    if (this.estado.estado !== 'reproduciendo') return;
    this.#cancelarFinal();
    this.actualizar({ estado: 'pausado', posicionMs: this.posicionMs, marca: Date.now() });
  }

  detener(): void {
    this.#cancelarFinal();
    this.actualizar({ estado: 'detenido', posicionMs: 0, marca: Date.now() });
    this.emitir('salto', 0);
  }

  siguiente(): void {
    if (this.#lista.avanzar(false)) this.#empezar();
    else this.detener();
  }

  anterior(): void {
    // As in any player: after three seconds, back to the start.
    if (this.posicionMs > 3000) this.posicionar(0);
    else if (this.#lista.retroceder()) this.#empezar();
  }

  posicionar(ms: number): void {
    const duracion = this.estado.pista?.duracionMs ?? 0;
    const posicionMs = Math.min(Math.max(0, ms), duracion);
    this.actualizar({ posicionMs, marca: Date.now() });
    this.emitir('salto', posicionMs);
    if (this.estado.estado === 'reproduciendo') this.#programarFinal();
  }

  ponerVolumen(volumen: number): void {
    this.actualizar({ volumen });
  }

  ponerAleatorio(activo: boolean): void {
    this.#lista.ponerAleatorio(activo);
    this.#publicarCola();
    this.actualizar({ aleatorio: activo, capacidades: this.#capacidades() });
  }

  ponerRepetir(modo: ModoRepetir): void {
    this.#lista.repetir = modo;
    this.actualizar({ repetir: modo, capacidades: this.#capacidades() });
  }

  ponerFavorita(activo: boolean): void {
    const id = this.estado.pista?.id ?? '';
    if (activo) this.#favoritas.add(id);
    else this.#favoritas.delete(id);
    this.actualizar({ favorita: activo });
  }

  irA(idCola: string): void {
    if (this.#lista.irA(idCola)) this.#empezar(true);
  }

  quitarDeCola(idCola: string): void {
    const eraActual = this.#lista.quitar(idCola);
    if (eraActual) this.#empezar();
    else this.#publicarCola();
  }

  vaciarCola(): void {
    this.#lista.recortar();
    this.#publicarCola();
    this.actualizar({ capacidades: this.#capacidades() });
  }

  moverEnCola(idCola: string, destino: number): void {
    this.#lista.mover(idCola, destino);
    this.#publicarCola();
    this.actualizar({ capacidades: this.#capacidades() });
  }

  async buscar(texto: string): Promise<Resultado[]> {
    const canciones = this.pistas
      .filter((p) => coincide(`${p.titulo} ${p.artista} ${p.album}`, texto))
      .slice(0, 6)
      .map((p) => resultado('cancion', p.id, p.titulo, p.artista, p.caratula));
    const albumes = [...new Map(this.pistas.map((p) => [p.album, p])).values()]
      .filter((p) => coincide(`${p.album} ${p.artista}`, texto))
      .slice(0, 3)
      .map((p) => resultado('album', p.album, p.album, p.artistaAlbum ?? p.artista, p.caratula));
    return [...canciones, ...albumes];
  }

  abrir({ tipo, id }: Resultado, modo: ModoAbrir): void {
    const elegidas = this.pistas.filter((p) => (tipo === 'album' ? p.album === id : p.id === id));
    if (elegidas.length === 0) return;
    if (modo === 'reproducir') {
      this.#lista.poner(elegidas);
      this.#empezar(true);
    } else {
      this.#lista.anadir(elegidas, modo);
      this.#publicarCola();
      this.actualizar({ capacidades: this.#capacidades() });
    }
  }

  cerrar(): void {
    this.#cancelarFinal();
  }

  protected override actualizar(cambio: Partial<EstadoFuente>): void {
    const { pista } = cambio;
    super.actualizar(
      pista === undefined ? cambio : { ...cambio, favorita: pista && this.#favoritas.has(pista.id) },
    );
  }

  /** Switches to the list's current song, keeping whether it was playing or not. */
  #empezar(forzarSonido = false): void {
    const pista = this.#lista.actual?.pista ?? null;
    const suena = pista !== null && (forzarSonido || this.estado.estado === 'reproduciendo');
    this.#publicarCola();
    const repite = pista !== null && pista.id === this.estado.pista?.id;
    this.actualizar({
      pista,
      estado: suena ? 'reproduciendo' : pista ? 'pausado' : 'detenido',
      posicionMs: 0,
      marca: Date.now(),
      capacidades: this.#capacidades(),
    });
    if (repite) this.emitir('salto', 0);
    // The current state is checked: whoever hears the change may have paused (the timer does).
    if (this.estado.estado === 'reproduciendo') this.#programarFinal();
    else this.#cancelarFinal();
  }

  /** A single timer at the end of the song: no polling of the position. */
  #programarFinal(): void {
    this.#cancelarFinal();
    const queda = (this.estado.pista?.duracionMs ?? 0) - this.posicionMs;
    this.#final = setTimeout(
      () => {
        if (this.#lista.avanzar(true)) this.#empezar();
        else this.detener();
        this.emitir('acaba', undefined);
      },
      Math.max(0, queda),
    );
  }

  #cancelarFinal(): void {
    if (this.#final) clearTimeout(this.#final);
    this.#final = null;
  }

  #publicarCola(): void {
    this.actualizarCola(this.#lista.cola());
  }

  #capacidades(): Capacidades {
    const hay = this.#lista.actual !== null;
    const { indice, elementos } = this.#lista.cola();
    return {
      reproducir: hay,
      pausar: hay,
      siguiente: hay && (indice < elementos.length - 1 || this.#lista.repetir !== 'no'),
      anterior: hay,
      posicionar: hay,
      aleatorio: true,
      repetir: true,
      editarCola: true,
    };
  }
}

const resultado = (
  tipo: Resultado['tipo'],
  id: string,
  titulo: string,
  subtitulo: string,
  caratula: string | undefined,
): Resultado => ({ fuente: 'simulada', tipo, id, titulo, subtitulo, ...(caratula ? { caratula } : {}) });
