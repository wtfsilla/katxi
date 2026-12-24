import { ipcMain } from 'electron';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { z } from 'zod';
import type { Resultado } from '@shared/search';
import { PERIODOS } from '@shared/statistics';
import type { PaginaExterna } from '@shared/types';
import { PAGINAS } from '@shared/types';
import type { Avisos, CanalAviso, CanalPeticion, Peticiones } from '@shared/ipc';
import { esquemaOrden } from '@shared/commands';
import { ORIGEN_INTERFAZ } from './protocol';
import { crearRegistro } from './log';

const registro = crearRegistro('ipc');

const nada = z.undefined();
/** It goes inside an address: nothing that could change it. */
const idApple = z.string().regex(/^[\w.-]{1,100}$/);
const fuente = z.enum(['apple', 'local', 'simulada']);
const nombre = z.string().max(2000);
const idLista = z.number().int().positive();
const idsPistas = z.array(z.string().regex(/^\d{1,15}$/)).max(200_000);
const ambito = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('todas') }),
  z.object({ tipo: z.literal('recientes') }),
  z.object({ tipo: z.literal('album'), clave: nombre }),
  z.object({ tipo: z.literal('artista'), nombre }),
  z.object({ tipo: z.literal('genero'), nombre }),
  z.object({ tipo: z.literal('lista'), id: idLista }),
]);
const claveApi = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{32}$/i);
const nombreLista = z.string().trim().min(1).max(200);

/** A color and nothing else: it ends up in a style sheet. */
const colorCss = z
  .string()
  .trim()
  .regex(/^[\w#%.,()\s/-]{1,120}$/);
const pixeles = z.number().finite().min(0).max(20_000);

/** Validation of each channel. TypeScript makes sure none is missing. */
const ESQUEMAS: { [C in CanalPeticion]: z.ZodType<Peticiones[C]['entrada']> } = {
  'instantanea:leer': nada,
  orden: esquemaOrden,
  'fuente:elegir': fuente,
  // The content is validated by `combinarConfig`, which knows every field.
  'config:cambiar': z.record(z.string(), z.unknown()) as z.ZodType<Peticiones['config:cambiar']['entrada']>,
  'sistema:reiniciar': nada,
  'sistema:leer': nada,
  'sistema:autoarranque': z.boolean(),
  'sistema:atajos-globales': z.boolean(),
  'apple:colocar': z.object({
    visible: z.boolean(),
    radio: z.number().min(0).max(60),
    rectangulo: z.object({ x: pixeles, y: pixeles, ancho: pixeles, alto: pixeles }),
  }),
  'apple:cargar': nada,
  'apple:ver': z.union([z.enum(['album', 'artista']), z.object({ lista: idApple })]),
  'apple:listas': nada,
  'apple:a-lista': z.object({
    id: idApple,
    destino: z.union([z.object({ lista: idApple }), z.object({ nombre: z.string().trim().min(1).max(200) })]),
  }),
  'apple:autoplay': z.boolean(),
  'apple:navegar': z.enum([
    'atras',
    'adelante',
    'recargar',
    'inicio',
    'novedades',
    'radio',
    'biblioteca',
    'buscar',
    'iniciar-sesion',
  ]),
  'apple:congelar': nada,
  'apple:colores': z.object({
    fondo: colorCss,
    vista: colorCss,
    texto: colorCss,
    textoSuave: colorCss,
    linea: colorCss,
    acento: colorCss,
    sobreAcento: colorCss,
  }),
  'ventana:accion': z.enum(['minimizar', 'maximizar', 'cerrar']),
  'ventana:mostrar': z.string().max(60),
  'mini:alternar': nada,
  'letras:leer': z.object({ otraVez: z.boolean() }),
  'letras:desfase': z.object({ clave: z.string().length(40), ms: z.number().min(-60_000).max(60_000) }),
  'temporizador:poner': z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('apagado') }),
    z.object({
      tipo: z.literal('minutos'),
      minutos: z.number().min(0.05).max(1440),
      suspender: z.boolean(),
    }),
    z.object({ tipo: z.literal('cancion'), suspender: z.boolean() }),
  ]),
  buscar: z.object({ fuente, texto: z.string().trim().min(1).max(200) }),
  abrir: z.object({
    resultado: z.object({
      fuente,
      tipo: z.enum(['cancion', 'album', 'artista', 'lista']),
      id: z.string().max(1000),
      titulo: z.string().max(2000),
      subtitulo: z.string().max(2000),
      caratula: z.string().max(3000).optional(),
    }) as z.ZodType<Resultado>,
    modo: z.enum(['reproducir', 'siguiente', 'final']),
  }),
  'enlace:abrir': z.string().max(3000),
  'css:abrir': nada,
  'sonido:leer': nada,
  'extras:abrir-pagina': z.enum(Object.keys(PAGINAS) as [PaginaExterna, ...PaginaExterna[]]),
  'extras:leer': nada,
  'lastfm:conectar': z.object({ clave: claveApi, secreto: claveApi }),
  'lastfm:completar': nada,
  'lastfm:desconectar': nada,
  'listenbrainz:conectar': z
    .string()
    .trim()
    .regex(/^[\w-]{8,100}$/),
  'listenbrainz:desconectar': nada,
  'estadisticas:leer': z.enum(PERIODOS),
  'estadisticas:borrar': nada,
  'archivos:abrir': z.array(z.string().min(1).max(4096)).min(1).max(1000),
  'biblioteca:estado': nada,
  'biblioteca:anadir-carpeta': z.enum(['sugerida', 'otra']),
  'biblioteca:quitar-carpeta': z.string().max(4096),
  'biblioteca:escanear': nada,
  'biblioteca:albumes': z.object({ artista: nombre.optional(), genero: nombre.optional() }) as z.ZodType<
    Peticiones['biblioteca:albumes']['entrada']
  >,
  'biblioteca:artistas': nada,
  'biblioteca:generos': nada,
  'biblioteca:canciones': z.object({
    ambito,
    orden: z.enum(['titulo', 'artista', 'album', 'anadida', 'duracion']).optional(),
  }) as z.ZodType<Peticiones['biblioteca:canciones']['entrada']>,
  'biblioteca:filtrar': z.string().max(200),
  'biblioteca:reproducir': z.object({
    que: z.union([ambito, z.object({ tipo: z.literal('ids'), ids: idsPistas })]),
    desde: z.string().max(20).optional(),
    modo: z.enum(['reproducir', 'siguiente', 'final']),
    aleatorio: z.boolean().optional(),
  }) as z.ZodType<Peticiones['biblioteca:reproducir']['entrada']>,
  'listas:leer': nada,
  'listas:crear': z.object({ nombre: nombreLista, pistas: idsPistas }),
  'listas:renombrar': z.object({ id: idLista, nombre: nombreLista }),
  'listas:importar': nada,
  'listas:exportar': idLista,
  'listas:borrar': idLista,
  'listas:anadir': z.object({ id: idLista, pistas: idsPistas }),
  'listas:ordenar': z.object({ id: idLista, pistas: idsPistas }),
};

export type Atenciones = {
  [C in CanalPeticion]: (
    datos: Peticiones[C]['entrada'],
    evento: IpcMainInvokeEvent,
  ) => Peticiones[C]['salida'] | Promise<Peticiones[C]['salida']>;
};

/** katxi windows that may ask for things and receive notices. */
const interfaces = new Set<WebContents>();

export function conectarInterfaz(contenido: WebContents): void {
  interfaces.add(contenido);
  contenido.once('destroyed', () => interfaces.delete(contenido));
}

export function avisar<C extends CanalAviso>(canal: C, datos: Avisos[C]): void {
  for (const contenido of interfaces) {
    if (!contenido.isDestroyed()) contenido.send(canal, datos);
  }
}

function origenFiable(evento: IpcMainInvokeEvent): boolean {
  const marco = evento.senderFrame;
  if (!marco || marco.parent !== null || !interfaces.has(evento.sender)) return false;
  const desarrollo = process.env['ELECTRON_RENDERER_URL'];
  return marco.url.startsWith(`${ORIGEN_INTERFAZ}/`) || (!!desarrollo && marco.url.startsWith(desarrollo));
}

export function atender(atenciones: Atenciones): void {
  for (const canal of Object.keys(ESQUEMAS) as CanalPeticion[]) {
    ipcMain.handle(canal, async (evento, datos: unknown) => {
      if (!origenFiable(evento)) {
        registro.aviso(`request "${canal}" rejected: it does not come from the interface`);
        throw new Error('Origin not allowed');
      }
      const leido = ESQUEMAS[canal].safeParse(datos);
      if (!leido.success) {
        registro.aviso(`request "${canal}" with invalid data`, leido.error.issues[0]?.message);
        throw new Error('Invalid data');
      }
      return (atenciones[canal] as (d: unknown, e: IpcMainInvokeEvent) => unknown)(leido.data, evento);
    });
  }
}
