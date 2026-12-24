import type {
  AlbumLocal,
  Ambito,
  ArtistaLocal,
  GeneroLocal,
  ListaLocal,
  OrdenCanciones,
} from '@shared/library';
import { VARIOS_ARTISTAS } from '@shared/library';
import type { Resultado } from '@shared/search';
import { normalizar } from '@shared/search';
import type { Pista } from '@shared/types';
import type { EntradaM3u } from './m3u';
import { casarRutas } from './m3u';
import type { BaseDatos } from '../database';
import type { AlmacenLocal } from '../sources/local';
import type { FilaPista } from './tags';

export const direccionCaratulaLocal = (nombre: string): string => `katxi://app/caratula/local/${nombre}`;

interface Fila {
  id: number | string;
  titulo: string;
  artista: string;
  album: string;
  artista_album: string;
  numero: number | null;
  disco: number | null;
  ano: number | null;
  compositor: string | null;
  duracion_ms: number;
  caratula: string | null;
  codec: string;
  frecuencia: number | null;
  bits: number | null;
  tasa: number | null;
  sin_perdida: number;
}

const COLUMNAS = `p.id, p.titulo, p.artista, p.album, p.artista_album, p.numero, p.disco, p.ano, p.compositor,
  p.duracion_ms, p.codec,
  -- Si esta canción no trae imagen, vale la de su álbum.
  COALESCE(p.caratula, (SELECT max(q.caratula) FROM pistas q WHERE q.clave_album = p.clave_album)) AS caratula,
  p.frecuencia, p.bits, p.tasa, p.sin_perdida`;

const EN_ALBUM = 'p.orden_album, p.clave_album, COALESCE(p.disco, 1), COALESCE(p.numero, 999), p.ruta';

const ORDENES: Record<OrdenCanciones, string> = {
  titulo: 'p.orden_titulo, p.orden_artista',
  artista: `p.orden_artista, p.ano, ${EN_ALBUM}`,
  album: EN_ALBUM,
  anadida: 'p.anadida DESC, p.id DESC',
  duracion: 'p.duracion_ms DESC',
};

/** For sorting: without accents, capitals or the leading article. */
export const paraOrdenar = (texto: string): string =>
  normalizar(texto)
    .replace(/^(el|la|los|las|the|a|an|un|una)\s+(?=\S)/, '')
    .replace(/^[^\p{L}\p{N}]+/u, '') || normalizar(texto);

/** "FLAC, 24 bit, 96 kHz" or "MP3, 320 kb/s". */
export function describirCalidad(
  f: Pick<Fila, 'codec' | 'frecuencia' | 'bits' | 'tasa' | 'sin_perdida'>,
): string {
  const codec = /mpeg.*layer 3/i.test(f.codec) ? 'MP3' : /mpeg-4.*aac|^aac/i.test(f.codec) ? 'AAC' : f.codec;
  const nombre = /vorbis/i.test(codec) ? 'Vorbis' : /opus/i.test(codec) ? 'Opus' : codec;
  if (!f.sin_perdida) return f.tasa ? `${nombre}, ${f.tasa} kb/s` : nombre;
  const khz = f.frecuencia ? `${String(f.frecuencia / 1000).replace('.', ',')} kHz` : '';
  return [nombre, f.bits ? `${f.bits} bit` : '', khz].filter(Boolean).join(', ');
}

/** Queries and changes on the local music. */
export class Biblioteca implements AlmacenLocal {
  /**
   * Songs opened from outside (Dolphin, the terminal). They are not saved: they last as long as katxi is
   * open.
   */
  readonly #sueltas = new Map<string, { ruta: string; pista: Pista }>();

  constructor(
    private readonly db: BaseDatos,
    /** What the favorites playlist is called when created, in the interface's language. */
    private readonly nombreFavoritas: () => string = () => 'Favoritas',
  ) {}

  // ---------------------------------------------------------------- Scanning

  conocidas(): [string, number, number, boolean][] {
    return this.db
      .todas<{ ruta: string; mtime: number; tamano: number; con: number }>(
        'SELECT ruta, mtime, tamano, caratula IS NOT NULL AS con FROM pistas',
      )
      .map((f) => [f.ruta, f.mtime, f.tamano, f.con === 1]);
  }

  guardar(filas: readonly FilaPista[], ahora = Date.now()): void {
    this.db.transaccion(() => {
      for (const f of filas) {
        // If it was already there, it keeps its identifier and date added: playlists and the queue remain
        // valid.
        const { id } = this.db.una<{ id: number }>(
          `INSERT INTO pistas (ruta, mtime, tamano, titulo, artista, album, artista_album, clave_album, numero, disco,
             ano, compositor, duracion_ms, caratula, codec, frecuencia, bits, tasa, sin_perdida, anadida,
             orden_titulo, orden_artista, orden_album)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (ruta) DO UPDATE SET mtime = excluded.mtime, tamano = excluded.tamano,
             titulo = excluded.titulo, artista = excluded.artista, album = excluded.album,
             artista_album = excluded.artista_album, clave_album = excluded.clave_album,
             numero = excluded.numero, disco = excluded.disco, ano = excluded.ano,
             compositor = excluded.compositor, duracion_ms = excluded.duracion_ms,
             caratula = excluded.caratula, codec = excluded.codec, frecuencia = excluded.frecuencia,
             bits = excluded.bits, tasa = excluded.tasa, sin_perdida = excluded.sin_perdida,
             orden_titulo = excluded.orden_titulo, orden_artista = excluded.orden_artista,
             orden_album = excluded.orden_album
           RETURNING id`,
          f.ruta,
          f.mtime,
          f.tamano,
          f.titulo,
          f.artista,
          f.album,
          f.artistaAlbum,
          f.claveAlbum,
          f.numero,
          f.disco,
          f.ano,
          f.compositor,
          f.duracionMs,
          f.caratula,
          f.codec,
          f.frecuencia,
          f.bits,
          f.tasa,
          f.sinPerdida ? 1 : 0,
          ahora,
          paraOrdenar(f.titulo),
          paraOrdenar(f.artistaAlbum),
          paraOrdenar(f.album),
        ) ?? { id: 0 };
        this.db.ejecutar('DELETE FROM generos WHERE pista = ?', id);
        for (const genero of f.generos) {
          this.db.ejecutar('INSERT OR IGNORE INTO generos (pista, nombre) VALUES (?, ?)', id, genero);
        }
      }
    });
  }

  olvidar(rutas: readonly string[]): void {
    this.db.transaccion(() => {
      for (const ruta of rutas) this.db.ejecutar('DELETE FROM pistas WHERE ruta = ?', ruta);
    });
  }

  olvidarCarpeta(carpeta: string): void {
    // Comparing the prefix avoids LIKE wildcards, which a path may contain.
    this.db.ejecutar('DELETE FROM pistas WHERE substr(ruta, 1, ?) = ?', carpeta.length + 1, `${carpeta}/`);
  }

  // ---------------------------------------------------------------- Queries

  total(): number {
    return this.db.una<{ n: number }>('SELECT count(*) AS n FROM pistas')?.n ?? 0;
  }

  albumes(ambito: { artista?: string; genero?: string } = {}): AlbumLocal[] {
    const { artista = null, genero = null } = ambito;
    return this.db
      .todas<{
        clave: string;
        titulo: string;
        artista: string;
        ano: number | null;
        pistas: number;
        duracion: number;
        caratula: string | null;
      }>(
        `SELECT p.clave_album AS clave, min(p.album) AS titulo, max(p.ano) AS ano, count(*) AS pistas,
           sum(p.duracion_ms) AS duracion, max(p.caratula) AS caratula,
           CASE WHEN count(DISTINCT p.artista_album) = 1 THEN min(p.artista_album) ELSE '${VARIOS_ARTISTAS}' END AS artista
         FROM pistas p
         WHERE (?1 IS NULL OR p.clave_album IN (SELECT clave_album FROM pistas WHERE artista_album = ?1 OR artista = ?1))
           AND (?2 IS NULL OR p.clave_album IN
             (SELECT q.clave_album FROM pistas q JOIN generos g ON g.pista = q.id WHERE g.nombre = ?2))
         GROUP BY p.clave_album
         ORDER BY ${artista === null ? 'min(p.orden_artista), ano, min(p.orden_album)' : 'ano DESC, min(p.orden_album)'}`,
        artista,
        genero,
      )
      .map(({ duracion, caratula, ...resto }) => ({
        ...resto,
        duracionMs: duracion,
        ...conCaratula(caratula),
      }));
  }

  artistas(): ArtistaLocal[] {
    return this.db
      .todas<{ nombre: string; albumes: number; pistas: number; caratula: string | null }>(
        `SELECT p.artista_album AS nombre, count(DISTINCT p.clave_album) AS albumes, count(*) AS pistas,
           max(p.caratula) AS caratula
         FROM pistas p WHERE p.artista_album <> '' GROUP BY p.artista_album ORDER BY min(p.orden_artista)`,
      )
      .map(({ caratula, ...resto }) => ({ ...resto, ...conCaratula(caratula) }));
  }

  generos(): GeneroLocal[] {
    return this.db
      .todas<{ nombre: string; albumes: number; pistas: number; caratula: string | null }>(
        `SELECT g.nombre, count(DISTINCT p.clave_album) AS albumes, count(*) AS pistas, max(p.caratula) AS caratula
         FROM generos g JOIN pistas p ON p.id = g.pista GROUP BY g.nombre ORDER BY pistas DESC, g.nombre`,
      )
      .map(({ caratula, ...resto }) => ({ ...resto, ...conCaratula(caratula) }));
  }

  canciones(ambito: Ambito, orden?: OrdenCanciones): Pista[] {
    const por = (defecto: string): string => (orden ? ORDENES[orden] : defecto);
    const pedir = (sql: string, ...datos: (string | number)[]): Pista[] =>
      this.db.todas<Fila>(`SELECT ${COLUMNAS} FROM pistas p ${sql}`, ...datos).map(aPista);
    switch (ambito.tipo) {
      case 'todas':
        return pedir(`ORDER BY ${por(ORDENES.artista)}`);
      case 'recientes':
        return pedir(`ORDER BY ${ORDENES.anadida} LIMIT 200`);
      case 'album':
        return pedir(`WHERE p.clave_album = ? ORDER BY ${por(EN_ALBUM)}`, ambito.clave);
      case 'artista':
        return pedir(
          `WHERE p.artista_album = ?1 OR p.artista = ?1 ORDER BY ${por(`p.ano DESC, ${EN_ALBUM}`)}`,
          ambito.nombre,
        );
      case 'genero':
        return pedir(
          `JOIN generos g ON g.pista = p.id WHERE g.nombre = ? ORDER BY ${por(ORDENES.artista)}`,
          ambito.nombre,
        );
      case 'lista':
        return pedir(
          `JOIN listas_pistas l ON l.ruta = p.ruta WHERE l.lista = ? ORDER BY ${orden ? ORDENES[orden] : 'l.posicion'}`,
          ambito.id,
        );
      default:
        return ambito satisfies never;
    }
  }

  /** Matching songs, for the screen's filter. */
  filtrar(texto: string, limite = 500): Pista[] {
    const consulta = aConsultaFts(texto);
    if (!consulta) return [];
    return this.db
      .todas<Fila>(
        `SELECT ${COLUMNAS} FROM pistas_fts f JOIN pistas p ON p.id = f.rowid
         WHERE pistas_fts MATCH ? ORDER BY bm25(pistas_fts, 10, 5, 3) LIMIT ?`,
        consulta,
        limite,
      )
      .map(aPista);
  }

  // ---------------------------------------------------------------- Source storage

  /** Accepts a song that is not in the library. */
  prestar(fila: FilaPista): Pista {
    const id = `suelta-${this.#sueltas.size + 1}`;
    const pista = aPista({
      ...fila,
      id,
      artista_album: fila.artistaAlbum,
      duracion_ms: fila.duracionMs,
      sin_perdida: Number(fila.sinPerdida),
    });
    this.#sueltas.set(id, { ruta: fila.ruta, pista });
    return pista;
  }

  ruta(id: string): string | null {
    const suelta = this.#sueltas.get(id);
    if (suelta) return suelta.ruta;
    return this.db.una<{ ruta: string }>('SELECT ruta FROM pistas WHERE id = ?', Number(id))?.ruta ?? null;
  }

  pistas(ids: readonly string[]): Pista[] {
    return ids.flatMap((id) => {
      const suelta = this.#sueltas.get(id);
      if (suelta) return [suelta.pista];
      const fila = this.db.una<Fila>(`SELECT ${COLUMNAS} FROM pistas p WHERE p.id = ?`, Number(id));
      return fila ? [aPista(fila)] : [];
    });
  }

  porRuta(ruta: string): Pista | null {
    const fila = this.db.una<Fila>(`SELECT ${COLUMNAS} FROM pistas p WHERE p.ruta = ?`, ruta);
    return fila ? aPista(fila) : null;
  }

  buscar(texto: string): Resultado[] {
    const consulta = normalizar(texto);
    const canciones = this.filtrar(texto, 6).map((p) =>
      resultado('cancion', p.id, p.titulo, p.artista, p.caratula),
    );
    const palabras = consulta.split(/\s+/).filter(Boolean);
    const casan = (...textos: string[]): boolean => {
      const donde = normalizar(textos.join(' '));
      return palabras.every((palabra) => donde.includes(palabra));
    };
    const albumes = this.albumes()
      .filter((a) => a.titulo && casan(a.titulo, a.artista))
      .slice(0, 3)
      .map((a) => resultado('album', a.clave, a.titulo, a.artista, a.caratula));
    const artistas = this.artistas()
      .filter((a) => casan(a.nombre))
      .slice(0, 2)
      .map((a) => resultado('artista', a.nombre, a.nombre, '', a.caratula));
    const listas = this.listas()
      .filter((l) => casan(l.nombre))
      .slice(0, 2)
      .map((l) => resultado('lista', String(l.id), l.nombre, '', l.caratulas[0]));
    return [...canciones, ...albumes, ...artistas, ...listas];
  }

  deResultado({ tipo, id }: Resultado): Pista[] {
    if (tipo === 'album') return this.canciones({ tipo: 'album', clave: id });
    if (tipo === 'artista') return this.canciones({ tipo: 'artista', nombre: id });
    if (tipo === 'lista') return this.canciones({ tipo: 'lista', id: Number(id) });
    // A single song goes on with the rest of its album.
    const clave = this.db.una<{ clave: string }>(
      'SELECT clave_album AS clave FROM pistas WHERE id = ?',
      Number(id),
    );
    return clave ? this.canciones({ tipo: 'album', clave: clave.clave }) : [];
  }

  // ---------------------------------------------------------------- Playlists

  listas(): ListaLocal[] {
    const caratulas = this.db.todas<{ lista: number; caratula: string }>(
      `SELECT l.lista, p.caratula FROM listas_pistas l JOIN pistas p ON p.ruta = l.ruta
       WHERE p.caratula IS NOT NULL GROUP BY l.lista, p.caratula ORDER BY l.lista, min(l.posicion)`,
    );
    return this.db
      .todas<{ id: number; nombre: string; pistas: number; duracion: number }>(
        `SELECT s.id, s.nombre, count(p.id) AS pistas, COALESCE(sum(p.duracion_ms), 0) AS duracion
         FROM listas s LEFT JOIN listas_pistas l ON l.lista = s.id LEFT JOIN pistas p ON p.ruta = l.ruta
         GROUP BY s.id ORDER BY s.favoritas DESC, s.nombre COLLATE NOCASE`,
      )
      .map(({ duracion, ...lista }) => ({
        ...lista,
        duracionMs: duracion,
        caratulas: caratulas
          .filter((c) => c.lista === lista.id)
          .slice(0, 4)
          .map((c) => direccionCaratulaLocal(c.caratula)),
      }));
  }

  esFavorita(id: string): boolean | null {
    if (this.#sueltas.has(id)) return null;
    return (
      this.db.una(
        `SELECT 1 FROM listas_pistas l JOIN listas s ON s.id = l.lista JOIN pistas p ON p.ruta = l.ruta
         WHERE s.favoritas = 1 AND p.id = ?`,
        Number(id),
      ) !== undefined
    );
  }

  /** The playlist is created with the first one, and also if it had been deleted. */
  ponerFavorita(id: string, activo: boolean): void {
    if (this.esFavorita(id) !== !activo) return;
    const buscar = (): number | undefined =>
      this.db.una<{ id: number }>('SELECT id FROM listas WHERE favoritas = 1')?.id;
    if (activo) {
      const lista = buscar() ?? this.crearLista(this.nombreFavoritas());
      this.db.ejecutar('UPDATE listas SET favoritas = 1 WHERE id = ?', lista);
      this.anadirALista(lista, [id]);
    } else {
      this.db.ejecutar(
        'DELETE FROM listas_pistas WHERE lista = ? AND ruta = ?',
        buscar() ?? 0,
        this.ruta(id),
      );
    }
  }

  crearLista(nombre: string): number {
    return (
      this.db.una<{ id: number }>(
        'INSERT INTO listas (nombre, creada) VALUES (?, ?) RETURNING id',
        nombre,
        Date.now(),
      )?.id ?? 0
    );
  }

  renombrarLista(id: number, nombre: string): void {
    this.db.ejecutar('UPDATE listas SET nombre = ? WHERE id = ?', nombre, id);
  }

  /** Creates a playlist with the songs from these files. Returns how many were found. */
  importarLista(nombre: string, rutas: readonly string[]): number {
    const conocidas = this.db.todas<{ ruta: string }>('SELECT ruta FROM pistas').map((f) => f.ruta);
    const halladas = casarRutas(rutas, conocidas).filter((ruta) => ruta !== null);
    if (halladas.length === 0) return 0;
    const id = this.crearLista(nombre);
    this.db.transaccion(() =>
      halladas.forEach((ruta, i) =>
        this.db.ejecutar('INSERT INTO listas_pistas (lista, posicion, ruta) VALUES (?, ?, ?)', id, i, ruta),
      ),
    );
    return halladas.length;
  }

  /** What is needed to write a playlist to a file. */
  entradasDeLista(id: number): EntradaM3u[] {
    return this.canciones({ tipo: 'lista', id }).flatMap((pista) => {
      const ruta = this.ruta(pista.id);
      return ruta ? [{ ...pista, ruta }] : [];
    });
  }

  borrarLista(id: number): void {
    this.db.ejecutar('DELETE FROM listas WHERE id = ?', id);
  }

  anadirALista(id: number, pistas: readonly string[]): void {
    this.db.transaccion(() => {
      let posicion =
        this.db.una<{ n: number }>(
          'SELECT COALESCE(max(posicion), -1) AS n FROM listas_pistas WHERE lista = ?',
          id,
        )?.n ?? -1;
      for (const pista of pistas) {
        const ruta = this.ruta(pista);
        if (!ruta) continue;
        posicion += 1;
        this.db.ejecutar(
          'INSERT INTO listas_pistas (lista, posicion, ruta) VALUES (?, ?, ?)',
          id,
          posicion,
          ruta,
        );
      }
    });
  }

  /** Leaves the playlist with exactly these songs and in this order. */
  ordenarLista(id: number, pistas: readonly string[]): void {
    this.db.transaccion(() => {
      // What is not shown because its disk is not mounted is kept, at the end.
      const ocultas = this.db.todas<{ ruta: string }>(
        `SELECT l.ruta FROM listas_pistas l LEFT JOIN pistas p ON p.ruta = l.ruta
         WHERE l.lista = ? AND p.id IS NULL ORDER BY l.posicion`,
        id,
      );
      this.db.ejecutar('DELETE FROM listas_pistas WHERE lista = ?', id);
      const rutas = [...pistas.map((p) => this.ruta(p)), ...ocultas.map((o) => o.ruta)].filter(
        (r) => r !== null,
      );
      for (const [posicion, ruta] of rutas.entries()) {
        this.db.ejecutar(
          'INSERT INTO listas_pistas (lista, posicion, ruta) VALUES (?, ?, ?)',
          id,
          posicion,
          ruta,
        );
      }
    });
  }
}

const conCaratula = (nombre: string | null): { caratula?: string } =>
  nombre ? { caratula: direccionCaratulaLocal(nombre) } : {};

function aPista(f: Fila): Pista {
  return {
    id: String(f.id),
    fuente: 'local',
    titulo: f.titulo,
    artista: f.artista,
    album: f.album,
    artistaAlbum: f.artista_album,
    duracionMs: f.duracion_ms,
    calidad: describirCalidad(f),
    ...conCaratula(f.caratula),
    ...(f.numero ? { numero: f.numero } : {}),
    ...(f.disco ? { disco: f.disco } : {}),
    ...(f.ano ? { fecha: String(f.ano) } : {}),
    ...(f.compositor ? { compositor: f.compositor } : {}),
  };
}

/** Each word is a prefix: "ros mot" finds "Rosalía – Motomami". */
export function aConsultaFts(texto: string): string {
  return (normalizar(texto).match(/[\p{L}\p{N}]+/gu) ?? []).map((palabra) => `"${palabra}"*`).join(' ');
}

const resultado = (
  tipo: Resultado['tipo'],
  id: string,
  titulo: string,
  subtitulo: string,
  caratula: string | undefined,
): Resultado => ({ fuente: 'local', tipo, id, titulo, subtitulo, ...(caratula ? { caratula } : {}) });
