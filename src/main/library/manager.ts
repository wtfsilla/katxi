import type { FSWatcher } from 'node:fs';
import { existsSync, readFileSync, readdirSync, watch } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { UtilityProcess } from 'electron';
import { utilityProcess } from 'electron';
import type { EstadoBiblioteca } from '@shared/library';
import type { Configuracion } from '../configuration';
import { Emisor } from '../emitter';
import { buscarPrograma } from '../local/mpv';
import { crearRegistro } from '../log';
import type { Biblioteca } from './library';
import type { EncargoEscaner, InformeEscaner } from './scanner';

const registro = crearRegistro('library');
/** Copying a whole record brings thousands of notices: it waits for things to calm down. */
const CALMA_MS = 4000;
const ILEGIBLES_A_LA_VISTA = 100;

/** Music folder according to `~/.config/user-dirs.dirs`. */
export function carpetaMusica(contenido: string, casa: string): string | null {
  const valor = /^XDG_MUSIC_DIR="(.*)"$/m.exec(contenido)?.[1];
  if (!valor) return null;
  const ruta = valor.replace(/^\$HOME/, casa).replace(/\/+$/, '');
  // Pointing to the home folder means "disabled".
  return ruta === casa || !ruta.startsWith('/') ? null : ruta;
}

function sugerirCarpeta(): string | null {
  const casa = homedir();
  try {
    const config = process.env['XDG_CONFIG_HOME'] ?? join(casa, '.config');
    const propia = carpetaMusica(readFileSync(join(config, 'user-dirs.dirs'), 'utf8'), casa);
    if (propia && existsSync(propia)) return propia;
  } catch {
    // Without the folders file: the usual names are tried.
  }
  return [join(casa, 'Música'), join(casa, 'Music')].find((ruta) => existsSync(ruta)) ?? null;
}

const accesible = (ruta: string): boolean => {
  try {
    return readdirSync(ruta).length > 0;
  } catch {
    return false;
  }
};

export interface OpcionesGestor {
  configuracion: Configuracion;
  biblioteca: Biblioteca;
  procesoEscaner: string;
  carpetaCaratulas: string;
}

/** Keeps the library up to date: launches the scanner and watches the folders. */
export class GestorBiblioteca extends Emisor<{ cambio: EstadoBiblioteca }> {
  #proceso: UtilityProcess | null = null;
  #escaneo: EstadoBiblioteca['escaneo'] = null;
  #ilegibles: EstadoBiblioteca['ilegibles'] = { total: 0, rutas: [] };
  #version = 0;
  #otraVez = false;
  #cerrado = false;
  #espera: NodeJS.Timeout | null = null;
  #vigilantes: FSWatcher[] = [];

  constructor(private readonly opciones: OpcionesGestor) {
    super();
  }

  get #carpetas(): string[] {
    return this.opciones.configuracion.actual.biblioteca.carpetas;
  }

  get hayCarpetas(): boolean {
    return this.#carpetas.length > 0;
  }

  estado(): EstadoBiblioteca {
    const sugerida = sugerirCarpeta();
    return {
      carpetas: this.#carpetas.map((ruta) => ({ ruta, accesible: accesible(ruta) })),
      sugerida: sugerida && !this.#carpetas.includes(sugerida) ? sugerida : null,
      escaneo: this.#escaneo,
      pistas: this.opciones.biblioteca.total(),
      ilegibles: this.#ilegibles,
      version: this.#version,
      hayMpv: buscarPrograma('mpv') !== null,
    };
  }

  iniciar(): void {
    if (!this.hayCarpetas) return;
    this.#vigilar();
    this.escanear();
  }

  anadir(ruta: string): void {
    if (this.#carpetas.includes(ruta)) return;
    this.opciones.configuracion.cambiar({ biblioteca: { carpetas: [...this.#carpetas, ruta] } });
    this.#vigilar();
    this.escanear();
  }

  anadirSugerida(): void {
    const sugerida = sugerirCarpeta();
    if (sugerida) this.anadir(sugerida);
  }

  quitar(ruta: string): void {
    this.opciones.configuracion.cambiar({
      biblioteca: { carpetas: this.#carpetas.filter((c) => c !== ruta) },
    });
    // Another folder may contain this one: only what no folder covers any more is forgotten.
    if (!this.#carpetas.some((c) => ruta.startsWith(`${c}/`))) this.opciones.biblioteca.olvidarCarpeta(ruta);
    this.#vigilar();
    this.#avisar(true);
    if (this.hayCarpetas) this.escanear();
  }

  escanear(): void {
    if (this.#proceso) {
      this.#otraVez = true;
      return;
    }
    const { biblioteca, procesoEscaner, carpetaCaratulas } = this.opciones;
    const encargo: EncargoEscaner = {
      carpetas: this.#carpetas,
      conocidas: biblioteca.conocidas(),
      carpetaCaratulas,
    };
    const inicio = Date.now();
    const proceso = utilityProcess.fork(procesoEscaner, [], {
      serviceName: 'katxi-escaner',
      stdio: 'inherit',
    });
    this.#proceso = proceso;
    this.#escaneo = { hechas: 0, total: 0 };
    this.#avisar(false);
    proceso.postMessage(encargo);
    proceso.on('message', (informe: InformeEscaner) => {
      if (this.#cerrado) return;
      if (informe.tipo === 'lote') biblioteca.guardar(informe.pistas);
      else if (informe.tipo === 'progreso') {
        this.#escaneo = { hechas: informe.hechas, total: informe.total };
        // With thousands of songs, the screens fill up as they are read.
        this.#avisar(informe.hechas > 0 && informe.hechas % 300 === 0);
      } else {
        biblioteca.olvidar(informe.desaparecidas);
        const { ilegibles } = informe;
        this.#ilegibles = { total: ilegibles.length, rutas: ilegibles.slice(0, ILEGIBLES_A_LA_VISTA) };
        registro.info(
          `scan in ${Date.now() - inicio} ms: ${this.#escaneo?.total ?? 0} read, ` +
            `${informe.desaparecidas.length} gone, ${ilegibles.length} unreadable`,
        );
      }
    });
    proceso.once('exit', (codigo) => {
      // katxi closes halfway through a scan: the database is no longer there.
      if (this.#cerrado) return;
      if (codigo !== 0) registro.error(`the scanner exited with code ${codigo}`);
      this.#proceso = null;
      this.#escaneo = null;
      this.#avisar(true);
      if (this.#otraVez) {
        this.#otraVez = false;
        this.escanear();
      }
    });
  }

  /** Something changed that does not come from the scanner (a playlist, for example). */
  tocar(): void {
    this.#avisar(true);
  }

  cerrar(): void {
    this.#cerrado = true;
    this.#dejarDeVigilar();
    this.#proceso?.kill();
  }

  #avisar(releer: boolean): void {
    if (releer) this.#version += 1;
    this.emitir('cambio', this.estado());
  }

  #vigilar(): void {
    this.#dejarDeVigilar();
    for (const carpeta of this.#carpetas) {
      try {
        const vigilante = watch(carpeta, { recursive: true }, () => this.#programar());
        vigilante.on('error', (error) => registro.aviso('no longer watching a folder', error));
        this.#vigilantes.push(vigilante);
      } catch (error) {
        registro.aviso('cannot watch a folder', error);
      }
    }
  }

  #programar(): void {
    if (this.#espera) clearTimeout(this.#espera);
    this.#espera = setTimeout(() => {
      this.#espera = null;
      this.escanear();
    }, CALMA_MS);
  }

  #dejarDeVigilar(): void {
    if (this.#espera) clearTimeout(this.#espera);
    for (const vigilante of this.#vigilantes) vigilante.close();
    this.#vigilantes = [];
  }
}
