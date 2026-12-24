import { app, dialog } from 'electron';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { leerArgumentos } from './arguments';
import { esOrdenCli } from '@shared/cli';
import { crearTraductor } from '@shared/i18n/index';
import { Aplicacion } from './application';
import { ejecutarCli } from './cli/client';
import { Configuracion } from './configuration';
import { plataformaGrafica } from './platform';
import { anunciarProtocolo } from './protocol';
import { crearRegistro } from './log';
import { crearCarpetas, rutas } from './paths';

/** Entry point: what must be decided before Chromium starts. */
const registro = crearRegistro('startup');

crearCarpetas();
// Each thing in its XDG folder: the browser session is data, not configuration.
app.setPath('userData', join(rutas.datos, 'navegador'));
app.setPath('sessionData', join(rutas.datos, 'navegador'));
app.setPath('crashDumps', join(rutas.estado, 'fallos'));
app.setAppLogsPath(rutas.estado);

const configuracion = new Configuracion(rutas.configuracion);
const argumentos = leerArgumentos(process.argv);

/**
 * Chromium chooses between Wayland and X11 before running this code, so the only way to respect the setting
 * is to start over with the argument in place.
 */
const { plataforma } = configuracion.actual.ventana;
// Without a server of that kind katxi could not open, so the setting could not be undone either.
const esPosible = Boolean(process.env[plataforma === 'x11' ? 'DISPLAY' : 'WAYLAND_DISPLAY']);
const hayQueRelanzar =
  !process.argv.some(esOrdenCli) &&
  plataforma !== 'auto' &&
  esPosible &&
  plataforma !== plataformaGrafica(process.argv, process.env) &&
  !process.argv.some((a) => a.startsWith('--ozone-platform='));
if (hayQueRelanzar) {
  registro.info(`reopening with ${plataforma}`);
  // `app.relaunch` does not get to act before `ready`. In an AppImage the file itself must be opened: the
  // mounted folder disappears on exit. With an inherited `CHROME_DESKTOP` this Electron crashes on startup.
  const { CHROME_DESKTOP: _, ...entorno } = process.env;
  spawn(
    process.env['APPIMAGE'] ?? process.execPath,
    [...process.argv.slice(1), `--ozone-platform=${plataforma}`],
    { detached: true, stdio: 'inherit', env: entorno },
  ).unref();
  app.exit(0);
}

app.commandLine.appendSwitch(
  'disable-features',
  [
    // katxi publishes its own MPRIS; Chromium's would be a second player in the panel.
    'MediaSessionService',
    'HardwareMediaKeyHandling',
    // With the audio in the main process, the mixer shows "katxi" and not "Chromium".
    'AudioServiceOutOfProcess',
  ].join(','),
);
// katxi's controls (MPRIS, tray, shortcuts) count as a user gesture.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

anunciarProtocolo();

/** A program that does not open and says nothing is the worst: what happened is reported. */
function noArranca(error: unknown): void {
  registro.error('katxi cannot start', error);
  const { idioma } = configuracion.actual;
  const t = crearTraductor(idioma === 'sistema' ? (app.getPreferredSystemLanguages()[0] ?? 'en') : idioma);
  const detalle = error instanceof Error ? error.message : String(error);
  dialog.showErrorBox(t('arranque.fallo'), t('arranque.fallo.texto', { detalle, carpeta: rutas.estado }));
  app.exit(1);
}

process.on('uncaughtException', (error) => registro.error('uncaught exception', error));
process.on('unhandledRejection', (motivo) => registro.error('unhandled promise rejection', motivo));

const primero = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith('--no-sandbox'));
if (esOrdenCli(primero)) {
  // The launcher normally takes care of it, without starting the whole of Electron. This is for the AppImage.
  const desde = process.argv.indexOf(primero ?? '');
  void ejecutarCli(process.argv.slice(desde), app.getVersion()).then((codigo) => app.exit(codigo));
} else if (hayQueRelanzar) {
  // Nothing else to do: the new copy takes over.
} else if (app.requestSingleInstanceLock()) {
  try {
    const aplicacion = new Aplicacion(configuracion, argumentos);
    app.on('second-instance', (_evento, argv, carpeta) =>
      aplicacion.segundaInstancia(leerArgumentos(argv, carpeta)),
    );
    app
      .whenReady()
      .then(() => aplicacion.arrancar())
      .catch(noArranca);
  } catch (error) {
    void app.whenReady().then(() => noArranca(error));
  }
} else {
  registro.info('katxi is already open: handing over to it');
  app.quit();
}
