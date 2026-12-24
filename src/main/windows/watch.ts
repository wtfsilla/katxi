import type { BrowserWindow } from 'electron';
import { crearRegistro } from '../log';

const registro = crearRegistro('window');
const INTENTOS = 3;
const PLAZO_MS = 60_000;

/**
 * If the process drawing a window crashes (out of memory, a graphics failure), it is loaded again: another
 * process handles the music and it keeps playing. Three crashes in a minute, and it gives up.
 */
export function recuperarSiCae(ventana: BrowserWindow): void {
  let caidas: number[] = [];
  ventana.webContents.on('render-process-gone', (_evento, { reason }) => {
    if (reason === 'clean-exit' || ventana.isDestroyed()) return;
    const ahora = Date.now();
    caidas = [...caidas.filter((c) => ahora - c < PLAZO_MS), ahora];
    registro.error(`the interface crashed (${reason}), ${caidas.length} of ${INTENTOS}`);
    // Reloading inside the notice itself would bring down the main process too.
    if (caidas.length <= INTENTOS) {
      setTimeout(() => {
        if (!ventana.isDestroyed()) ventana.webContents.reload();
      }, 300);
    }
  });
}
