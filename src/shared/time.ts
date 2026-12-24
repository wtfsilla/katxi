/** `3:07` or `1:02:07`. The unknown is written `–:––`. */
export function formatearTiempo(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '–:––';
  const total = Math.floor(ms / 1000);
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const segundos = String(total % 60).padStart(2, '0');
  return horas > 0 ? `${horas}:${String(minutos).padStart(2, '0')}:${segundos}` : `${minutos}:${segundos}`;
}

/** For screen readers: `3 min 7 s`. */
export function tiempoHablado(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutos = Math.floor(total / 60);
  return minutos > 0 ? `${minutos} min ${total % 60} s` : `${total} s`;
}
