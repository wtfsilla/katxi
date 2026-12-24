/** Typed event emitter. Returns the function that cancels the subscription. */
export class Emisor<Eventos extends object> {
  readonly #oyentes = new Map<keyof Eventos, Set<(dato: never) => void>>();

  al<E extends keyof Eventos>(evento: E, funcion: (dato: Eventos[E]) => void): () => void {
    let grupo = this.#oyentes.get(evento);
    if (!grupo) this.#oyentes.set(evento, (grupo = new Set()));
    grupo.add(funcion as (dato: never) => void);
    return () => grupo.delete(funcion as (dato: never) => void);
  }

  protected emitir<E extends keyof Eventos>(evento: E, dato: Eventos[E]): void {
    for (const funcion of this.#oyentes.get(evento) ?? []) (funcion as (dato: Eventos[E]) => void)(dato);
  }
}
