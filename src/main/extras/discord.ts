import { randomUUID } from 'node:crypto';
import type { Socket } from 'node:net';
import { connect } from 'node:net';
import { join } from 'node:path';
import type { EstadoDiscord, Pista } from '@shared/types';
import { posicionEn } from '@shared/types';
import { crearRegistro } from '../log';
import type { Reproductor } from '../player';

const registro = crearRegistro('discord');

/** Discord allows about five changes every twenty seconds. */
const REPOSO_MS = 1500;
/** If Discord is not open, its door is not knocked on again for a while. */
const ENTRE_INTENTOS_MS = 20_000;
const ESCUCHANDO = 2;
/** While something plays and Discord is not open, how often to look again. */
const REINTENTO_MS = 30_000;
/** `status_display_type`: what the member list shows after "Listening to". */
const MOSTRAR = { katxi: 0, artista: 1, cancion: 2 } as const;

const SALUDO = 0;
const MARCO = 1;
const CIERRE = 2;
const PING = 3;
const PONG = 4;

/** Folders where it leaves its connection: regular package, Flatpak, Snap and Vesktop. */
export function rutasDiscord(carpeta: string): string[] {
  const donde = [
    '',
    'app/com.discordapp.Discord',
    'app/dev.vencord.Vesktop',
    '.flatpak/com.discordapp.Discord/xdg-run',
    '.flatpak/dev.vencord.Vesktop/xdg-run',
    'snap.discord',
  ];
  return donde.flatMap((d) => [0, 1, 2].map((n) => join(carpeta, d, `discord-ipc-${n}`)));
}

/** Discord requires between 2 and 128 characters. */
const ajustar = (texto: string): string => (texto.length < 2 ? `${texto}  ` : texto.slice(0, 128));

export interface AspectoDiscord {
  conBoton: boolean;
  muestra: keyof typeof MOSTRAR;
}

export function actividad(
  pista: Pista,
  posicionMs: number,
  { conBoton, muestra }: AspectoDiscord,
  ahora = Date.now(),
): object {
  const inicio = Math.round(ahora - posicionMs);
  const enlace =
    pista.fuente === 'apple' && pista.url?.startsWith('https://music.apple.com/') ? pista.url : null;
  return {
    type: ESCUCHANDO,
    status_display_type: MOSTRAR[muestra],
    details: ajustar(pista.titulo),
    ...(pista.artista ? { state: ajustar(pista.artista) } : {}),
    timestamps: { start: inicio, ...(pista.duracionMs > 0 ? { end: inicio + pista.duracionMs } : {}) },
    assets: {
      // Only public covers: those of your files do not leave the computer.
      ...(pista.caratula?.startsWith('https://') ? { large_image: pista.caratula } : {}),
      ...(pista.album ? { large_text: ajustar(pista.album) } : {}),
    },
    ...(conBoton && enlace ? { buttons: [{ label: 'Apple Music', url: enlace }] } : {}),
  };
}

export function empaquetar(codigo: number, datos: unknown): Buffer {
  const cuerpo = Buffer.from(JSON.stringify(datos));
  const cabecera = Buffer.alloc(8);
  cabecera.writeUInt32LE(codigo, 0);
  cabecera.writeUInt32LE(cuerpo.length, 4);
  return Buffer.concat([cabecera, cuerpo]);
}

export interface OpcionesDiscord {
  config: () => { activo: boolean; idAplicacion: string } & AspectoDiscord;
  carpeta: string;
  alCambiar?: (estado: EstadoDiscord) => void;
}

/** Shows on Discord what is playing, talking to its application through a local socket. */
export class Discord {
  #conexion: Socket | null = null;
  #lista = false;
  #conectando = false;
  #ultimoIntento = 0;
  #reposo: NodeJS.Timeout | null = null;
  #reintento: NodeJS.Timeout | null = null;
  #estado: EstadoDiscord = 'apagado';
  #resto = Buffer.alloc(0);
  #firma = '';
  readonly #cancelar: (() => void)[];

  constructor(
    private readonly reproductor: Reproductor,
    private readonly opciones: OpcionesDiscord,
  ) {
    this.#cancelar = [
      reproductor.al('estado', () => this.#programar()),
      reproductor.al('salto', () => {
        this.#firma = '';
        this.#programar();
      }),
    ];
  }

  /** To report it in Settings: not saying why nothing shows is what confuses people most. */
  get estado(): EstadoDiscord {
    return this.#estado;
  }

  /** The switch or the identifier changed. */
  aplicar(): void {
    this.#desconectar();
    this.#ultimoIntento = 0;
    const { activo, idAplicacion } = this.opciones.config();
    if (!activo || !idAplicacion) this.#poner(activo ? 'falta-id' : 'apagado');
    // It connects even if nothing is playing, to be able to say right away whether it works.
    else void this.#conectar().then(() => this.#programar());
  }

  cerrar(): void {
    for (const cancelar of this.#cancelar) cancelar();
    this.#desconectar();
  }

  #programar(): void {
    const { activo, idAplicacion } = this.opciones.config();
    if (!activo || !idAplicacion) return;
    this.#reposo ??= setTimeout(() => {
      this.#reposo = null;
      void this.#actualizar();
    }, REPOSO_MS);
  }

  async #actualizar(): Promise<void> {
    const { estado, pista } = this.reproductor.estado;
    const suena = estado === 'reproduciendo' && pista !== null && pista.fuente !== 'simulada';
    // Removed while paused: Discord cannot stop the counter.
    const firma = suena ? `${pista.fuente}:${pista.id}:${pista.duracionMs}` : '';
    if (firma === this.#firma && this.#lista) return;
    if (!this.#lista) {
      if (suena) await this.#conectar();
      if (!this.#lista) {
        // Discord may have been opened later than katxi.
        if (suena && this.#estado === 'sin-discord')
          this.#reintento ??= setTimeout(() => {
            this.#reintento = null;
            this.#programar();
          }, REINTENTO_MS);
        return;
      }
    }
    this.#firma = firma;
    const activity = suena
      ? actividad(pista, posicionEn(this.reproductor.estado), this.opciones.config())
      : null;
    this.#conexion?.write(
      empaquetar(MARCO, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: randomUUID() }),
    );
  }

  async #conectar(): Promise<void> {
    if (this.#conectando || Date.now() - this.#ultimoIntento < ENTRE_INTENTOS_MS) return;
    this.#conectando = true;
    this.#ultimoIntento = Date.now();
    try {
      for (const ruta of rutasDiscord(this.opciones.carpeta)) {
        const conexion = await abrir(ruta);
        if (!conexion) continue;
        await this.#saludar(conexion);
        return;
      }
      this.#poner('sin-discord');
    } finally {
      this.#conectando = false;
    }
  }

  async #saludar(conexion: Socket): Promise<void> {
    this.#conexion = conexion;
    this.#resto = Buffer.alloc(0);
    conexion.on('close', () => {
      if (this.#conexion !== conexion) return;
      const estaba = this.#lista;
      this.#desconectar();
      // Discord was closed. If it had not greeted yet, its refusal is reported below.
      if (estaba) this.#poner('sin-discord');
      this.#programar();
    });
    const saludado = new Promise<boolean>((listo) => {
      const reloj = setTimeout(() => listo(false), 4000);
      conexion.on('data', (trozo: Buffer) => {
        this.#recibir(trozo, () => {
          clearTimeout(reloj);
          listo(true);
        });
      });
      conexion.once('close', () => listo(false));
    });
    conexion.write(empaquetar(SALUDO, { v: 1, client_id: this.opciones.config().idAplicacion }));
    if (await saludado) {
      this.#lista = true;
      this.#poner('conectado');
      registro.info('connected');
    } else {
      registro.aviso('Discord did not accept the connection: check the application identifier');
      this.#desconectar();
      this.#poner('rechazado');
    }
  }

  #recibir(trozo: Buffer, alSaludar: () => void): void {
    this.#resto = Buffer.concat([this.#resto, trozo]);
    while (this.#resto.length >= 8) {
      const codigo = this.#resto.readUInt32LE(0);
      const largo = this.#resto.readUInt32LE(4);
      if (this.#resto.length < 8 + largo) return;
      const cuerpo = this.#resto.subarray(8, 8 + largo).toString();
      this.#resto = this.#resto.subarray(8 + largo);
      if (codigo === PING) this.#conexion?.write(empaquetar(PONG, JSON.parse(cuerpo || '{}')));
      else if (codigo === CIERRE) this.#desconectar();
      else if (cuerpo.includes('"READY"')) alSaludar();
      else if (cuerpo.includes('"evt":"ERROR"'))
        registro.aviso('Discord does not accept it:', cuerpo.slice(0, 300));
    }
  }

  #poner(estado: EstadoDiscord): void {
    if (estado === this.#estado) return;
    this.#estado = estado;
    this.opciones.alCambiar?.(estado);
  }

  #desconectar(): void {
    if (this.#reposo) clearTimeout(this.#reposo);
    if (this.#reintento) clearTimeout(this.#reintento);
    this.#reposo = null;
    this.#reintento = null;
    const conexion = this.#conexion;
    this.#conexion = null;
    this.#lista = false;
    this.#firma = '';
    conexion?.destroy();
  }
}

const abrir = (ruta: string): Promise<Socket | null> =>
  new Promise((listo) => {
    const conexion = connect(ruta);
    conexion.once('connect', () => listo(conexion));
    conexion.on('error', () => listo(null));
  });
