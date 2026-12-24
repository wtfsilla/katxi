import { useState } from 'preact/hooks';
import type { Pista } from '@shared/types';
import { t } from '../state/store';
import { Icono } from './basics';

/** Address of the cover at the requested size, always through katxi's cache. */
export function direccionCaratula(caratula: string | undefined, lado: number): string | null {
  if (!caratula) return null;
  // Rounded to a few sizes to make the most of the cache.
  const real = [128, 320, 640, 1200].find((n) => n >= lado * window.devicePixelRatio) ?? 1200;
  if (!caratula.startsWith('https://')) return `${caratula}?t=${real}`;
  return `katxi://app/caratula/remota?t=${real}&u=${encodeURIComponent(caratula)}`;
}

export function Caratula({ pista, lado, clase }: { pista: Pista | null; lado: number; clase?: string }) {
  const [rota, setRota] = useState<string | null>(null);
  const direccion = direccionCaratula(pista?.caratula, lado);
  return (
    <div class={`caratula ${clase ?? ''}`}>
      {direccion && direccion !== rota ? (
        <img
          key={direccion}
          src={direccion}
          alt={pista?.album ? t('rep.caratula', { album: pista.album }) : ''}
          draggable={false}
          decoding="async"
          onError={() => setRota(direccion)}
        />
      ) : (
        <Icono nombre="nota" lado={Math.round(lado * 0.36)} />
      )}
    </div>
  );
}
