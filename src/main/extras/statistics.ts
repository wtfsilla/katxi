import type { Estadisticas, Periodo, Puesto } from '@shared/statistics';
import type { BaseDatos } from '../database';
import type { Escucha, Oyente } from './listener';

const DIA_MS = 86_400_000;
/** A song counts as heard from half a minute or half its length. */
const cuenta = (duracionMs: number, escuchadoMs: number): boolean =>
  escuchadoMs >= 30_000 || (duracionMs > 0 && escuchadoMs >= duracionMs / 2);

/** Local date `YYYY-MM-DD`. */
export function fechaLocal(momento: number): string {
  const f = new Date(momento);
  const dos = (n: number): string => String(n).padStart(2, '0');
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

/** Days in a row up to today. If nothing has played yet today, yesterday's streak is still alive. */
export function calcularRacha(dias: ReadonlySet<string>, ahora: number): number {
  let racha = 0;
  // At noon, so that clock changes neither skip nor repeat a day.
  const mediodia = new Date(ahora).setHours(12, 0, 0, 0);
  for (let i = dias.has(fechaLocal(mediodia)) ? 0 : 1; dias.has(fechaLocal(mediodia - i * DIA_MS)); i++)
    racha += 1;
  return racha;
}

function inicioDe(periodo: Periodo, ahora: number): number {
  const hoy = new Date(ahora).setHours(0, 0, 0, 0);
  if (periodo === 'semana') return hoy - 6 * DIA_MS;
  if (periodo === 'mes') return hoy - 29 * DIA_MS;
  if (periodo === 'ano')
    return new Date(new Date(ahora).getFullYear(), new Date(ahora).getMonth() - 11, 1).getTime();
  return 0;
}

/** Listening history, only on this computer. */
export class HistorialEscuchas {
  readonly #cancelar: () => void;

  constructor(
    private readonly db: BaseDatos,
    oyente: Oyente,
    activas: () => boolean,
  ) {
    this.#cancelar = oyente.al('fin', (escucha) => {
      if (activas()) this.apuntar(escucha);
    });
  }

  cerrar(): void {
    this.#cancelar();
  }

  apuntar({ pista, inicio, escuchadoMs }: Escucha): void {
    if (!cuenta(pista.duracionMs, escuchadoMs)) return;
    this.db.ejecutar(
      `INSERT INTO escuchas (momento, fuente, titulo, artista, album, duracion_ms, escuchado_ms, caratula)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      inicio,
      pista.fuente,
      pista.titulo,
      pista.artista,
      pista.album,
      Math.round(pista.duracionMs),
      Math.round(escuchadoMs),
      pista.caratula ?? null,
    );
  }

  borrar(): void {
    this.db.ejecutar('DELETE FROM escuchas');
  }

  leer(periodo: Periodo, ahora = Date.now()): Estadisticas {
    const desde = inicioDe(periodo, ahora);
    const total = this.db.una<{ ms: number; n: number; distintas: number; artistas: number }>(
      `SELECT COALESCE(sum(escuchado_ms), 0) AS ms, count(*) AS n,
         count(DISTINCT titulo || char(0) || artista) AS distintas, count(DISTINCT artista) AS artistas
       FROM escuchas WHERE momento >= ?`,
      desde,
    ) ?? { ms: 0, n: 0, distintas: 0, artistas: 0 };

    const top = (nombre: string, detalle: string, grupo: string, filtro = ''): Puesto[] =>
      this.db
        .todas<{ nombre: string; detalle: string; veces: number; ms: number; caratula: string | null }>(
          `SELECT ${nombre} AS nombre, ${detalle} AS detalle, count(*) AS veces, sum(escuchado_ms) AS ms,
             max(caratula) AS caratula
           FROM escuchas WHERE momento >= ? ${filtro} GROUP BY ${grupo} ORDER BY veces DESC, ms DESC LIMIT 10`,
          desde,
        )
        .map(({ caratula, ...puesto }) => ({ ...puesto, ...(caratula ? { caratula } : {}) }));

    // JavaScript knows the local time, with its summer and winter changes.
    const porHora = Array.from({ length: 24 }, () => 0);
    const porTramo = new Map<string, number>();
    const largo = periodo === 'ano' || periodo === 'todo' ? 7 : 10;
    for (const { momento, ms } of this.db.todas<{ momento: number; ms: number }>(
      'SELECT momento, escuchado_ms AS ms FROM escuchas WHERE momento >= ? ORDER BY momento',
      desde,
    )) {
      const hora = new Date(momento).getHours();
      porHora[hora] = (porHora[hora] ?? 0) + ms;
      const clave = fechaLocal(momento).slice(0, largo);
      porTramo.set(clave, (porTramo.get(clave) ?? 0) + ms);
    }
    const dias = new Set(
      this.db
        .todas<{ momento: number }>('SELECT momento FROM escuchas WHERE momento >= ?', ahora - 400 * DIA_MS)
        .map((f) => fechaLocal(f.momento)),
    );

    return {
      totalMs: total.ms,
      canciones: total.n,
      distintas: total.distintas,
      artistas: total.artistas,
      racha: calcularRacha(dias, ahora),
      topCanciones: top('titulo', 'artista', 'titulo, artista'),
      topArtistas: top('artista', "''", 'artista', "AND artista <> ''"),
      topAlbumes: top('album', 'min(artista)', 'album', "AND album <> ''"),
      porHora,
      evolucion: this.#evolucion(porTramo, periodo, desde, ahora),
    };
  }

  /** Fills in the days or months without music: a gap in the chart also says something. */
  #evolucion(
    porTramo: ReadonlyMap<string, number>,
    periodo: Periodo,
    desde: number,
    ahora: number,
  ): Estadisticas['evolucion'] {
    const claves: string[] = [];
    if (periodo === 'semana' || periodo === 'mes') {
      const mediodia = new Date(desde).setHours(12, 0, 0, 0);
      for (let t = mediodia; t <= ahora + DIA_MS / 2; t += DIA_MS) claves.push(fechaLocal(t));
    } else {
      const [primera] = porTramo.keys();
      const inicio =
        periodo === 'ano' ? new Date(desde) : primera ? new Date(`${primera}-15T12:00:00`) : null;
      if (!inicio) return [];
      const mes = new Date(inicio.getFullYear(), inicio.getMonth(), 15);
      for (; mes.getTime() < ahora + 16 * DIA_MS; mes.setMonth(mes.getMonth() + 1)) {
        const clave = fechaLocal(mes.getTime()).slice(0, 7);
        if (clave <= fechaLocal(ahora).slice(0, 7)) claves.push(clave);
      }
    }
    return [...new Set(claves)].map((clave) => ({ clave, ms: porTramo.get(clave) ?? 0 }));
  }
}
