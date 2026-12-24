import { existsSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { StatementSync } from 'node:sqlite';
import { crearRegistro } from './log';

const registro = crearRegistro('database');

/**
 * Schema changes, in order. Once released, an entry is never touched: another one is added at the end.
 * SQLite's `user_version` says how many have been applied.
 */
const MIGRACIONES: string[] = [
  `CREATE TABLE letras (
     clave TEXT PRIMARY KEY,
     datos TEXT NOT NULL,
     momento INTEGER NOT NULL
   ) STRICT;
   CREATE TABLE desfases (
     clave TEXT PRIMARY KEY,
     ms INTEGER NOT NULL
   ) STRICT;`,

  `CREATE TABLE pistas (
     id INTEGER PRIMARY KEY,
     ruta TEXT NOT NULL UNIQUE,
     mtime INTEGER NOT NULL,
     tamano INTEGER NOT NULL,
     titulo TEXT NOT NULL,
     artista TEXT NOT NULL,
     album TEXT NOT NULL,
     artista_album TEXT NOT NULL,
     clave_album TEXT NOT NULL,
     numero INTEGER,
     disco INTEGER,
     ano INTEGER,
     compositor TEXT,
     duracion_ms INTEGER NOT NULL,
     caratula TEXT,
     codec TEXT NOT NULL,
     frecuencia INTEGER,
     bits INTEGER,
     tasa INTEGER,
     sin_perdida INTEGER NOT NULL,
     anadida INTEGER NOT NULL,
     orden_titulo TEXT NOT NULL,
     orden_artista TEXT NOT NULL,
     orden_album TEXT NOT NULL
   ) STRICT;
   CREATE INDEX pistas_album ON pistas (clave_album);
   CREATE INDEX pistas_artista_album ON pistas (artista_album);
   CREATE INDEX pistas_artista ON pistas (artista);

   CREATE TABLE generos (
     pista INTEGER NOT NULL REFERENCES pistas (id) ON DELETE CASCADE,
     nombre TEXT NOT NULL,
     PRIMARY KEY (pista, nombre)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX generos_nombre ON generos (nombre);

   -- Búsqueda de texto sin tildes y por el principio de cada palabra.
   CREATE VIRTUAL TABLE pistas_fts USING fts5 (
     titulo, artista, album,
     content = 'pistas', content_rowid = 'id',
     tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
   );
   CREATE TRIGGER pistas_alta AFTER INSERT ON pistas BEGIN
     INSERT INTO pistas_fts (rowid, titulo, artista, album) VALUES (new.id, new.titulo, new.artista, new.album);
   END;
   CREATE TRIGGER pistas_baja AFTER DELETE ON pistas BEGIN
     INSERT INTO pistas_fts (pistas_fts, rowid, titulo, artista, album)
     VALUES ('delete', old.id, old.titulo, old.artista, old.album);
   END;
   CREATE TRIGGER pistas_cambio AFTER UPDATE ON pistas BEGIN
     INSERT INTO pistas_fts (pistas_fts, rowid, titulo, artista, album)
     VALUES ('delete', old.id, old.titulo, old.artista, old.album);
     INSERT INTO pistas_fts (rowid, titulo, artista, album) VALUES (new.id, new.titulo, new.artista, new.album);
   END;

   CREATE TABLE listas (
     id INTEGER PRIMARY KEY,
     nombre TEXT NOT NULL,
     creada INTEGER NOT NULL
   ) STRICT;
   -- Guarda la ruta y no el identificador: si el disco falta un día, la lista no se vacía.
   CREATE TABLE listas_pistas (
     lista INTEGER NOT NULL REFERENCES listas (id) ON DELETE CASCADE,
     posicion INTEGER NOT NULL,
     ruta TEXT NOT NULL,
     PRIMARY KEY (lista, posicion)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE recuerdos (
     clave TEXT PRIMARY KEY,
     valor TEXT NOT NULL
   ) STRICT;`,

  `CREATE TABLE envios (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     servicio TEXT NOT NULL,
     datos TEXT NOT NULL
   ) STRICT;
   CREATE INDEX envios_servicio ON envios (servicio, id);

   CREATE TABLE escuchas (
     id INTEGER PRIMARY KEY,
     momento INTEGER NOT NULL,
     fuente TEXT NOT NULL,
     titulo TEXT NOT NULL,
     artista TEXT NOT NULL,
     album TEXT NOT NULL,
     duracion_ms INTEGER NOT NULL,
     escuchado_ms INTEGER NOT NULL,
     caratula TEXT
   ) STRICT;
   CREATE INDEX escuchas_momento ON escuchas (momento);`,

  // Favorites are one more playlist, marked so that it can be found even if renamed.
  `ALTER TABLE listas ADD COLUMN favoritas INTEGER NOT NULL DEFAULT 0;
   CREATE UNIQUE INDEX listas_favoritas ON listas (favoritas) WHERE favoritas = 1;`,
];

/** SQLite codes for a damaged file: SQLITE_CORRUPT and SQLITE_NOTADB. */
const DANADA = new Set([11, 26]);

/** The SQLite included in Electron: no native modules to compile and no server. */
export class BaseDatos {
  readonly #db: DatabaseSync;
  readonly #preparadas = new Map<string, StatementSync>();

  constructor(fichero: string, migraciones: readonly string[] = MIGRACIONES) {
    this.#db = new DatabaseSync(fichero);
    // WAL allows reading while writing; NORMAL avoids waiting for the disk on every entry.
    this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.#migrar(migraciones);
  }

  /**
   * Opens the database. If it is damaged (a power cut, a failing disk), sets it aside and starts another:
   * katxi has to open, and the library is read again from the folders.
   */
  static abrir(fichero: string): BaseDatos {
    // With a normal exit this file disappears: if it is there, last time ended badly.
    const aMedias = existsSync(`${fichero}-wal`);
    try {
      const db = new BaseDatos(fichero);
      if (!aMedias || db.estaSana()) return db;
      db.cerrar();
    } catch (error) {
      const { errcode } = error as { errcode?: number };
      // Locked or without permission is not damaged: setting it aside would mean losing the data.
      if (errcode === undefined || !DANADA.has(errcode & 0xff)) throw error;
    }
    registro.error(`damaged database: kept as ${fichero}.estropeada, starting another`);
    renameSync(fichero, `${fichero}.estropeada`);
    for (const resto of ['-wal', '-shm']) rmSync(`${fichero}${resto}`, { force: true });
    return new BaseDatos(fichero);
  }

  estaSana(): boolean {
    try {
      return this.una<{ quick_check: string }>('PRAGMA quick_check(1)')?.quick_check === 'ok';
    } catch {
      return false;
    }
  }

  /** Query prepared once and reused. */
  preparar(sql: string): StatementSync {
    let sentencia = this.#preparadas.get(sql);
    if (!sentencia) this.#preparadas.set(sql, (sentencia = this.#db.prepare(sql)));
    return sentencia;
  }

  todas<T>(sql: string, ...datos: (string | number | null)[]): T[] {
    return this.preparar(sql).all(...datos) as T[];
  }

  una<T>(sql: string, ...datos: (string | number | null)[]): T | undefined {
    return this.preparar(sql).get(...datos) as T | undefined;
  }

  ejecutar(sql: string, ...datos: (string | number | null)[]): void {
    this.preparar(sql).run(...datos);
  }

  /** All or nothing, and much faster than writing one by one. */
  transaccion<T>(tarea: () => T): T {
    this.#db.exec('BEGIN');
    try {
      const resultado = tarea();
      this.#db.exec('COMMIT');
      return resultado;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Small loose pieces of data kept between sessions (the queue, for example). */
  recordar(clave: string, valor: unknown): void {
    this.ejecutar(
      'INSERT OR REPLACE INTO recuerdos (clave, valor) VALUES (?, ?)',
      clave,
      JSON.stringify(valor),
    );
  }

  recuerdo<T>(clave: string): T | null {
    const fila = this.una<{ valor: string }>('SELECT valor FROM recuerdos WHERE clave = ?', clave);
    return fila ? (JSON.parse(fila.valor) as T) : null;
  }

  cerrar(): void {
    this.#preparadas.clear();
    this.#db.close();
  }

  #migrar(migraciones: readonly string[]): void {
    const { user_version: hechas } = this.#db.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    for (const [i, sql] of migraciones.entries()) {
      if (i < hechas) continue;
      this.transaccion(() => this.#db.exec(`${sql}; PRAGMA user_version = ${i + 1};`));
      registro.info(`schema updated to version ${i + 1}`);
    }
  }
}
