import type { BrowserWindow } from 'electron';

/** Time for the page to draw something. After that, it is shown with its background color. */
const MARGEN_MS = 250;

/**
 * Shows a new window once it has content. On Wayland `ready-to-show` may never come (measured with the
 * miniplayer on KWin), and then having loaded is enough.
 */
export function mostrarAlCargar(ventana: BrowserWindow, alMostrar?: () => void): void {
  let hecho = false;
  const mostrar = (): void => {
    if (hecho || ventana.isDestroyed()) return;
    hecho = true;
    ventana.show();
    alMostrar?.();
  };
  ventana.once('ready-to-show', mostrar);
  ventana.webContents.once('did-finish-load', () => setTimeout(mostrar, MARGEN_MS));
}
