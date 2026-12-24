import { readFileSync } from 'node:fs';
import { app } from 'electron';

/** Graphics platform according to the arguments and, if they say nothing, the environment. */
export function plataformaGrafica(argumentos: readonly string[], entorno: NodeJS.ProcessEnv): string {
  const forzada = argumentos.find((a) => a.startsWith('--ozone-platform='))?.split('=')[1];
  if (forzada && forzada !== 'auto') return forzada;
  return entorno['WAYLAND_DISPLAY'] && entorno['XDG_SESSION_TYPE'] !== 'x11' ? 'wayland' : 'x11';
}

/** The one the graphics process really uses; if it does not exist yet, the one matching the environment. */
export function plataformaActual(): string {
  const grafico = app.getAppMetrics().find((proceso) => proceso.type === 'GPU');
  try {
    const orden = grafico ? readFileSync(`/proc/${grafico.pid}/cmdline`, 'utf8').split('\0') : [];
    if (orden.some((a) => a.startsWith('--ozone-platform='))) return plataformaGrafica(orden, {});
  } catch {
    // The process may have ended in between.
  }
  return plataformaGrafica(process.argv, process.env);
}
