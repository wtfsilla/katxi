import * as electron from 'electron';
import type { EstadoWidevine } from '@shared/types';
import { crearRegistro } from './log';

const registro = crearRegistro('widevine');

/** In regular Electron `components` does not exist: the app works, but without DRM. */
const componentes = (electron as { components?: Electron.Components }).components;

/**
 * Installs the Widevine module (castLabs/Google download it the first time) and waits. It never fails:
 * without Widevine Apple's page can be used, although it does not play.
 */
export async function prepararWidevine(): Promise<EstadoWidevine> {
  if (!componentes) {
    registro.aviso('this is not castLabs Electron: no Widevine');
    return 'no-disponible';
  }
  try {
    await componentes.whenReady();
    const cdm = Object.values(componentes.status())[0];
    // castLabs may consider the wait over without having installed anything: only having a version counts.
    if (!cdm?.version) throw new Error(cdm?.status ?? 'not-installed');
    registro.info(`Widevine ${cdm.version} ready`);
    return 'listo';
  } catch (error) {
    registro.error('Widevine could not be installed', error instanceof Error ? error.message : error);
    return 'error';
  }
}
