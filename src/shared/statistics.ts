export const PERIODOS = ['semana', 'mes', 'ano', 'todo'] as const;
export type Periodo = (typeof PERIODOS)[number];

export interface Puesto {
  nombre: string;
  detalle: string;
  veces: number;
  ms: number;
  caratula?: string;
}

export interface Estadisticas {
  totalMs: number;
  canciones: number;
  distintas: number;
  artistas: number;
  /** Days in a row with music up to today. */
  racha: number;
  topCanciones: Puesto[];
  topArtistas: Puesto[];
  topAlbumes: Puesto[];
  /** Milliseconds per hour of the day (24). */
  porHora: number[];
  /** Milliseconds per day or per month, depending on the period. `clave` is an ISO date. */
  evolucion: { clave: string; ms: number }[];
}
