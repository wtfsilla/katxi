import { z } from 'zod';

/** The page is not trusted: everything that comes from it is validated and trimmed. */
const texto = (max: number) => z.string().max(max);

const esquemaPista = z.object({
  id: texto(200),
  titulo: texto(1000),
  artista: texto(1000),
  album: texto(1000),
  duracionMs: z.number().min(0).max(86_400_000).catch(0),
  caratula: texto(2000).optional().catch(undefined),
  url: texto(2000).optional().catch(undefined),
  numero: z.number().int().min(0).optional().catch(undefined),
  disco: z.number().int().min(0).optional().catch(undefined),
  generos: z.array(texto(200)).max(20).optional().catch(undefined),
  compositor: texto(1000).optional().catch(undefined),
  fecha: texto(40).optional().catch(undefined),
  explicita: z.boolean().optional().catch(undefined),
});

export type PistaApple = z.infer<typeof esquemaPista>;

export const esquemaMensajeApple = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('comprobado'),
    version: texto(200).nullable(),
    comprobaciones: z
      .array(
        z.object({
          id: texto(60),
          critica: z.boolean(),
          correcta: z.boolean(),
          detalle: texto(300).optional(),
        }),
      )
      .max(40),
  }),
  z.object({
    tipo: z.literal('estado'),
    estado: z.enum(['detenido', 'cargando', 'reproduciendo', 'pausado']),
    pista: esquemaPista.nullable(),
    posicionMs: z.number().min(0).max(86_400_000).catch(0),
    volumen: z.number().min(0).max(1).catch(1),
    aleatorio: z.boolean(),
    repetir: z.enum(['no', 'todas', 'una']),
    posicionable: z.boolean(),
  }),
  z.object({ tipo: z.literal('preparando'), activo: z.boolean() }),
  /** A key that is a shortcut in katxi, pressed while the page had the focus. */
  z.object({ tipo: z.literal('atajo'), atajo: texto(40), repite: z.boolean() }),
  z.object({ tipo: z.literal('posicion'), ms: z.number().min(0).max(86_400_000) }),
  z.object({
    tipo: z.literal('cola'),
    elementos: z.array(z.object({ idCola: texto(60), pista: esquemaPista })).max(400),
    indice: z.number().int().min(-1),
    total: z.object({ canciones: z.number().int().min(0), duracionMs: z.number().min(0) }),
  }),
  z.object({
    tipo: z.literal('sesion'),
    iniciada: z.boolean(),
    soloMuestras: z.boolean(),
    kbps: z.number().int().min(0).max(100_000).nullable(),
    tienda: texto(10).nullable(),
    /** When the queue ends, goes on with similar music. Null: it cannot be known. */
    autoplay: z.boolean().nullable(),
  }),
  z.object({
    tipo: z.literal('resultados'),
    peticion: z.number().int(),
    resultados: z
      .array(
        z.object({
          tipo: z.enum(['cancion', 'album', 'artista', 'lista']),
          id: texto(200),
          titulo: texto(1000),
          subtitulo: texto(1000),
          caratula: texto(2000).optional().catch(undefined),
          editable: z.boolean().optional(),
        }),
      )
      .max(600),
  }),
  z.object({
    tipo: z.literal('favorita'),
    id: texto(200),
    activa: z.boolean(),
    /** It could not be saved: `activa` is how it was. */
    fallo: z.boolean(),
  }),
  z.object({
    tipo: z.literal('letra'),
    peticion: z.number().int(),
    sincronizada: z.boolean(),
    lineas: z
      .array(
        z.object({
          ms: z.number().min(0).max(86_400_000),
          texto: texto(1000),
          palabras: z
            .array(z.object({ ms: z.number().min(0).max(86_400_000), texto: texto(200) }))
            .max(300)
            .optional()
            .catch(undefined),
        }),
      )
      .max(500),
  }),
  /** Answer to something that can only go right or wrong. */
  z.object({ tipo: z.literal('hecho'), peticion: z.number().int(), bien: z.boolean() }),
  /** A play or pause command has been fulfilled. Whatever changes from here on is the page's doing. */
  z.object({ tipo: z.literal('cumplida') }),
  z.object({ tipo: z.literal('error'), codigo: texto(200) }),
]);

export type MensajeApple = z.input<typeof esquemaMensajeApple>;

export type OrdenApple =
  | {
      tipo:
        | 'reproducir'
        | 'pausar'
        | 'detener'
        | 'siguiente'
        | 'anterior'
        | 'soltar'
        | 'releer'
        | 'vaciar'
        | 'iniciar-sesion';
    }
  | { tipo: 'posicionar'; segundos: number }
  | { tipo: 'volumen'; valor: number }
  | { tipo: 'aleatorio'; activo: boolean }
  | { tipo: 'favorita'; id: string; activa: boolean }
  | { tipo: 'repetir'; modo: 'no' | 'todas' | 'una' }
  | { tipo: 'ir-a' | 'quitar'; idCola: string }
  | { tipo: 'mover'; idCola: string; destino: number }
  | { tipo: 'navegar'; ruta: string }
  | { tipo: 'buscar'; peticion: number; texto: string }
  | { tipo: 'letra'; peticion: number; id: string }
  | { tipo: 'listas'; peticion: number }
  /** Adds a song to one of the account's playlists, or creates one with it. */
  | { tipo: 'a-lista'; peticion: number; id: string; destino: { lista: string } | { nombre: string } }
  | { tipo: 'autoplay'; activo: boolean }
  | { tipo: 'opciones'; unClic: boolean; clicAleatorio: boolean; teclas: string[] }
  | {
      tipo: 'abrir';
      clase: 'cancion' | 'album' | 'artista' | 'lista';
      id: string;
      modo: 'reproducir' | 'siguiente' | 'final';
    };
