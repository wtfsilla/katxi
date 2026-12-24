import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { CANALES_AVISO, CANALES_PETICION } from '@shared/ipc';

/**
 * Bridge for the interface. It only lets the contract's channels through; the main process validates the
 * data, and does not trust the caller.
 */
const peticiones = new Set<string>(CANALES_PETICION);
const avisos = new Set<string>(CANALES_AVISO);

contextBridge.exposeInMainWorld('katxi', {
  pedir(canal: string, datos?: unknown): Promise<unknown> {
    if (!peticiones.has(canal)) return Promise.reject(new Error(`Unknown channel: ${canal}`));
    return ipcRenderer.invoke(canal, datos);
  },
  alRecibir(canal: string, funcion: (datos: unknown) => void): () => void {
    if (!avisos.has(canal)) throw new Error(`Unknown notice: ${canal}`);
    const oyente = (_evento: IpcRendererEvent, datos: unknown): void => funcion(datos);
    ipcRenderer.on(canal, oyente);
    return () => ipcRenderer.removeListener(canal, oyente);
  },
  rutaDe: (archivo: File): string => webUtils.getPathForFile(archivo),
});
