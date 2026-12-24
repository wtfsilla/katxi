import { contextBridge, ipcRenderer } from 'electron';
import { ganchoMusicKit } from './hook';
import { CANAL_MENSAJE, CANAL_ORDEN } from './channels';
import type { MensajeApple, OrdenApple } from './messages';
import { KBPS_MAXIMOS, SELECTORES } from './web';

/**
 * Bridge for Apple's view. The page gets no global object: the hook runs once in its world with two
 * functions, and can only send messages that the main process validates.
 */
const enPruebas = process.argv.includes('--katxi-pruebas');
const enWebDeMusica = ['music.apple.com', 'beta.music.apple.com'].includes(location.hostname);

if ((enWebDeMusica || enPruebas) && window.top === window) {
  contextBridge.executeInMainWorld({
    func: ganchoMusicKit,
    args: [
      (mensaje: MensajeApple): void => ipcRenderer.send(CANAL_MENSAJE, mensaje),
      (funcion: (orden: OrdenApple) => void): void => {
        ipcRenderer.on(CANAL_ORDEN, (_evento, orden: OrdenApple) => funcion(orden));
      },
      { selectores: SELECTORES, kbps: KBPS_MAXIMOS, esperaMs: enPruebas ? 3000 : 45_000 },
    ],
  });
}
