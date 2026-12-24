import type { ChildProcess } from 'node:child_process';
import { execFile, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BANDAS, Q, atenuacion } from '@shared/equalizer';
import { Emisor } from '../emitter';
import { crearRegistro } from '../log';

const registro = crearRegistro('equalizer');
const ejecutar = promisify(execFile);

/** Name of the virtual output katxi's sound goes through. */
export const NODO_ECUALIZADOR = 'katxi_ecualizador';

const lineal = (db: number): string => (10 ** (db / 20)).toFixed(6);
const cadena = (texto: string): string => JSON.stringify(texto);

/** Filter values, in PipeWire's notation: `"b1:Gain" 3.5`. */
export function parametros(ganancias: readonly number[]): string {
  const bandas = BANDAS.map((_, i) => `"b${i + 1}:Gain" ${(ganancias[i] ?? 0).toFixed(2)}`);
  return `{ params = [ "previo:Mult" ${lineal(atenuacion(ganancias))} ${bandas.join(' ')} ] }`;
}

/** Configuration for a PipeWire that only loads the filter. Empty `destino`: the system's output. */
export function configuracionFiltro(ganancias: readonly number[], destino: string): string {
  const nodos = BANDAS.map(
    (hz, i) =>
      `{ type = builtin name = b${i + 1} label = bq_peaking control = { "Freq" = ${hz}.0 "Q" = ${Q.toFixed(4)} "Gain" = ${(ganancias[i] ?? 0).toFixed(2)} } }`,
  );
  const enlaces = BANDAS.map(
    (_, i) => `{ output = "${i === 0 ? 'previo' : `b${i}`}:Out" input = "b${i + 1}:In" }`,
  );
  return `# La escribe katxi. Los cambios se pierden.
context.properties = { log.level = 1 }
context.spa-libs = {
  audio.convert.* = audioconvert/libspa-audioconvert
  support.* = support/libspa-support
}
context.modules = [
  { name = libpipewire-module-rt flags = [ ifexists nofail ] }
  { name = libpipewire-module-protocol-native }
  { name = libpipewire-module-client-node }
  { name = libpipewire-module-adapter }
  { name = libpipewire-module-filter-chain
    args = {
      node.description = "katxi (ecualizador)"
      media.name = "katxi (ecualizador)"
      filter.graph = {
        nodes = [
          { type = builtin name = previo label = linear control = { "Mult" = ${lineal(atenuacion(ganancias))} "Add" = 0.0 } }
          ${nodos.join('\n          ')}
        ]
        links = [
          ${enlaces.join('\n          ')}
        ]
        inputs = [ "previo:In" ]
        outputs = [ "b${BANDAS.length}:Out" ]
      }
      audio.channels = 2
      audio.position = [ FL FR ]
      capture.props = {
        node.name = ${cadena(NODO_ECUALIZADOR)}
        media.class = Audio/Sink
        # Que nunca se elija sola como salida del sistema.
        priority.session = 0
        priority.driver = 0
      }
      playback.props = {
        node.name = "${NODO_ECUALIZADOR}_salida"
        # Sin música no mantiene despierta la tarjeta.
        node.passive = true
        ${destino ? `target.object = ${cadena(destino)}` : ''}
      }
    }
  }
]
`;
}

/**
 * The equalizer is a `pipewire` process that creates a virtual output with ten filters. The sound arrives
 * once Chromium or mpv have already let go of it, so it plays no part in protected playback.
 */
export class Filtro extends Emisor<{ salida: undefined }> {
  #proceso: ChildProcess | null = null;

  constructor(
    private readonly programas: { pipewire: string; pwCli: string },
    private readonly fichero: string,
  ) {
    super();
  }

  static enCarpeta(programas: { pipewire: string; pwCli: string }, carpeta: string): Filtro {
    return new Filtro(programas, join(carpeta, 'ecualizador.conf'));
  }

  get enMarcha(): boolean {
    return this.#proceso !== null;
  }

  arrancar(ganancias: readonly number[], destino: string): void {
    this.parar();
    writeFileSync(this.fichero, configuracionFiltro(ganancias, destino), { mode: 0o600 });
    // The `cat` ends when its input closes, also if katxi dies suddenly.
    const guion = '"$0" -c "$1" & hijo=$!; cat >/dev/null; kill "$hijo" 2>/dev/null; wait "$hijo"';
    const proceso = spawn('/bin/sh', ['-c', guion, this.programas.pipewire, this.fichero], {
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    this.#proceso = proceso;
    proceso.stderr.on('data', (texto: Buffer) => registro.aviso(texto.toString().trim()));
    proceso.once('error', (error) => registro.error('does not start', error));
    proceso.once('exit', () => {
      if (this.#proceso !== proceso) return;
      this.#proceso = null;
      this.emitir('salida', undefined);
    });
  }

  /** Changes the filters on the fly, without cutting the sound. */
  async ajustar(idObjeto: string, ganancias: readonly number[]): Promise<void> {
    await ejecutar(this.programas.pwCli, ['set-param', idObjeto, 'Props', parametros(ganancias)], {
      timeout: 2000,
    }).catch((error: unknown) => registro.aviso('could not adjust', error));
  }

  parar(): void {
    const proceso = this.#proceso;
    this.#proceso = null;
    proceso?.stdin?.end();
  }
}
