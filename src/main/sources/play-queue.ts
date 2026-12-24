import type { Cola, ElementoCola, ModoRepetir, Pista } from '@shared/types';

/**
 * Playback queue for the sources that manage it in-house (local and demo). Pure logic: no timers and no
 * audio.
 */
export class ListaReproduccion {
  #elementos: ElementoCola[] = [];
  #indice = -1;
  #aleatorio = false;
  /** Order before shuffling, to be able to go back to it. */
  #ordenOriginal: string[] = [];
  #contador = 0;
  repetir: ModoRepetir = 'no';

  constructor(private readonly azar: () => number = Math.random) {}

  get aleatorio(): boolean {
    return this.#aleatorio;
  }

  get actual(): ElementoCola | null {
    return this.#elementos[this.#indice] ?? null;
  }

  get longitud(): number {
    return this.#elementos.length;
  }

  cola(): Cola {
    return { elementos: [...this.#elementos], indice: this.#indice };
  }

  poner(pistas: readonly Pista[], inicio = 0): void {
    this.#elementos = pistas.map((pista) => this.#crear(pista));
    this.#ordenOriginal = this.#elementos.map((e) => e.idCola);
    this.#indice = pistas.length === 0 ? -1 : Math.min(Math.max(0, inicio), pistas.length - 1);
    if (this.#aleatorio) this.#barajar(true);
  }

  /** Place each item would take without shuffling. Null if it has not been shuffled. */
  puestos(): number[] | null {
    if (!this.#aleatorio) return null;
    const puesto = new Map(this.#ordenOriginal.map((id, i) => [id, i]));
    return this.#elementos.map((e) => puesto.get(e.idCola) ?? 0);
  }

  /**
   * Leaves the queue just as it was. With `puestos`, already shuffled and knowing how to return to its order.
   */
  restaurar(pistas: readonly Pista[], indice: number, puestos: readonly number[] | null): void {
    this.#aleatorio = false;
    this.poner(pistas, indice);
    if (!puestos) return;
    this.#aleatorio = true;
    this.#ordenOriginal = this.#elementos
      .map(({ idCola }, i) => ({ idCola, puesto: puestos[i] ?? i }))
      .sort((a, b) => a.puesto - b.puesto)
      .map(({ idCola }) => idCola);
  }

  anadir(pistas: readonly Pista[], donde: 'siguiente' | 'final'): void {
    const nuevos = pistas.map((pista) => this.#crear(pista));
    const ids = nuevos.map((e) => e.idCola);
    const actual = this.actual;
    if (donde === 'final' || !actual) {
      this.#elementos.push(...nuevos);
      this.#ordenOriginal.push(...ids);
    } else {
      this.#elementos.splice(this.#indice + 1, 0, ...nuevos);
      this.#ordenOriginal.splice(this.#ordenOriginal.indexOf(actual.idCola) + 1, 0, ...ids);
    }
    if (this.#indice < 0 && this.#elementos.length > 0) this.#indice = 0;
  }

  /**
   * Moves on. `automatico` tells "the song ended" from "next was pressed": repeating one only repeats in the
   * first case. Returns whether there is something to play.
   */
  avanzar(automatico: boolean): boolean {
    if (this.#indice < 0) return false;
    if (automatico && this.repetir === 'una') return true;
    if (this.#indice + 1 < this.#elementos.length) {
      this.#indice += 1;
      return true;
    }
    if (this.repetir === 'no') return false;
    this.#indice = 0;
    return true;
  }

  retroceder(): boolean {
    if (this.#indice < 0) return false;
    if (this.#indice > 0) this.#indice -= 1;
    else if (this.repetir === 'todas') this.#indice = this.#elementos.length - 1;
    return true;
  }

  /** What would play when the current one ends, to join them without a gap. */
  proximo(): ElementoCola | null {
    if (this.#indice < 0) return null;
    if (this.repetir === 'una') return this.actual;
    const siguiente = this.#elementos[this.#indice + 1];
    if (siguiente) return siguiente;
    return this.repetir === 'todas' ? (this.#elementos[0] ?? null) : null;
  }

  irA(idCola: string): boolean {
    const indice = this.#buscar(idCola);
    if (indice < 0) return false;
    this.#indice = indice;
    return true;
  }

  /** Returns `true` if what was playing was removed. */
  quitar(idCola: string): boolean {
    const indice = this.#buscar(idCola);
    if (indice < 0) return false;
    const eraActual = indice === this.#indice;
    this.#elementos.splice(indice, 1);
    this.#ordenOriginal = this.#ordenOriginal.filter((id) => id !== idCola);
    if (indice < this.#indice || this.#indice >= this.#elementos.length) this.#indice -= 1;
    if (this.#elementos.length === 0) this.#indice = -1;
    return eraActual;
  }

  /** Removes what comes after the current one. */
  recortar(): void {
    this.#elementos.length = this.#indice + 1;
    const quedan = new Set(this.#elementos.map((e) => e.idCola));
    this.#ordenOriginal = this.#ordenOriginal.filter((id) => quedan.has(id));
  }

  mover(idCola: string, destino: number): void {
    const origen = this.#buscar(idCola);
    if (origen < 0) return;
    const actual = this.actual;
    const [elemento] = this.#elementos.splice(origen, 1);
    if (!elemento) return;
    this.#elementos.splice(Math.min(destino, this.#elementos.length), 0, elemento);
    if (actual) this.#indice = this.#elementos.indexOf(actual);
    // In normal order, moving also changes the order it goes back to.
    if (!this.#aleatorio) this.#ordenOriginal = this.#elementos.map((e) => e.idCola);
  }

  vaciar(): void {
    this.#elementos = [];
    this.#ordenOriginal = [];
    this.#indice = -1;
  }

  ponerAleatorio(activo: boolean): void {
    if (activo === this.#aleatorio) return;
    this.#aleatorio = activo;
    if (activo) {
      this.#barajar(false);
      return;
    }
    const actual = this.actual;
    const puesto = new Map(this.#ordenOriginal.map((id, i) => [id, i]));
    this.#elementos.sort((a, b) => (puesto.get(a.idCola) ?? 0) - (puesto.get(b.idCola) ?? 0));
    if (actual) this.#indice = this.#elementos.indexOf(actual);
  }

  /** Shuffles what is left to play; with `todo`, the current one becomes the first. */
  #barajar(todo: boolean): void {
    const actual = this.actual;
    if (todo && actual) {
      this.#elementos = [actual, ...this.#elementos.filter((e) => e !== actual)];
      this.#indice = 0;
    }
    for (let i = this.#elementos.length - 1; i > this.#indice + 1; i--) {
      const j = this.#indice + 1 + Math.floor(this.azar() * (i - this.#indice));
      const a = this.#elementos[i];
      const b = this.#elementos[j];
      if (a && b) [this.#elementos[i], this.#elementos[j]] = [b, a];
    }
  }

  #buscar(idCola: string): number {
    return this.#elementos.findIndex((e) => e.idCola === idCola);
  }

  #crear(pista: Pista): ElementoCola {
    this.#contador += 1;
    return { idCola: `${pista.fuente}-${this.#contador}`, pista };
  }
}
