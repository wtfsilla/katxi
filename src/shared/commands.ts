import { z } from 'zod';

/**
 * Playback commands. It is the only vocabulary the interface, MPRIS, the tray, the shortcuts and the command
 * line use to talk to the player.
 */
export const esquemaOrden = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('reproducir') }),
  z.object({ tipo: z.literal('pausar') }),
  z.object({ tipo: z.literal('alternar') }),
  z.object({ tipo: z.literal('detener') }),
  z.object({ tipo: z.literal('siguiente') }),
  z.object({ tipo: z.literal('anterior') }),
  z.object({ tipo: z.literal('posicionar'), ms: z.number().min(0).max(86_400_000) }),
  z.object({ tipo: z.literal('desplazar'), ms: z.number().min(-86_400_000).max(86_400_000) }),
  z.object({ tipo: z.literal('volumen'), valor: z.number().min(0).max(1) }),
  z.object({ tipo: z.literal('volumen-relativo'), delta: z.number().min(-1).max(1) }),
  z.object({ tipo: z.literal('silenciar'), activo: z.boolean().optional() }),
  z.object({ tipo: z.literal('aleatorio'), activo: z.boolean().optional() }),
  z.object({ tipo: z.literal('repetir'), modo: z.enum(['no', 'todas', 'una']).optional() }),
  z.object({ tipo: z.literal('favorita'), activo: z.boolean().optional() }),
  z.object({ tipo: z.literal('ir-a'), idCola: z.string().min(1).max(120) }),
  z.object({ tipo: z.literal('quitar-de-cola'), idCola: z.string().min(1).max(120) }),
  /** Removes what is left to play. What is playing goes on. */
  z.object({ tipo: z.literal('vaciar-cola') }),
  z.object({
    tipo: z.literal('mover-en-cola'),
    idCola: z.string().min(1).max(120),
    destino: z.number().int().min(0).max(100_000),
  }),
]);

export type Orden = z.infer<typeof esquemaOrden>;
export type TipoOrden = Orden['tipo'];
