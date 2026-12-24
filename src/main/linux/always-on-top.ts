import { execFile } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { crearRegistro } from '../log';
import { rutas } from '../paths';
import type { Bus } from './bus';

const registro = crearRegistro('always-on-top');

export type MetodoVisible = 'x11' | 'kwin' | 'hyprland' | 'ninguno';

/**
 * On Wayland a window cannot put itself above the others: the compositor decides. Those that allow it from
 * outside each have their own way.
 */
export function metodoVisible(esWayland: boolean, entorno: NodeJS.ProcessEnv): MetodoVisible {
  if (!esWayland) return 'x11';
  if (entorno['HYPRLAND_INSTANCE_SIGNATURE']) return 'hyprland';
  if ((entorno['XDG_CURRENT_DESKTOP'] ?? '').toUpperCase().split(':').includes('KDE')) return 'kwin';
  return 'ninguno';
}

/** KWin script that finds the window by its title and keeps it above, on every desktop. */
export const guionKwin = (titulo: string, activo: boolean): string => `
const titulo = ${JSON.stringify(titulo)};
function aplicar(ventana) {
  if (!ventana || ventana.caption !== titulo) return;
  ventana.keepAbove = ${activo};
  ventana.onAllDesktops = ${activo};
  ventana.skipTaskbar = ${activo};
  ventana.skipPager = ${activo};
  ventana.skipSwitcher = ${activo};
}
workspace.windowList().forEach(aplicar);
`;

const KWIN = { destino: 'org.kde.KWin', ruta: '/Scripting', interfaz: 'org.kde.kwin.Scripting' } as const;

async function porKwin(bus: Bus, titulo: string, activo: boolean): Promise<void> {
  const nombre = 'katxi-miniplayer';
  const fichero = join(rutas.ejecucion, `${nombre}.js`);
  await writeFile(fichero, guionKwin(titulo, activo), { mode: 0o600 });
  try {
    // If it was left loaded from another time, KWin would refuse to load it again.
    await bus.llamar({ ...KWIN, metodo: 'unloadScript', firma: 's', datos: [nombre] }).catch(() => []);
    const [id] = await bus.llamar({ ...KWIN, metodo: 'loadScript', firma: 'ss', datos: [fichero, nombre] });
    await bus.llamar({
      destino: KWIN.destino,
      ruta: `/Scripting/Script${String(id)}`,
      interfaz: 'org.kde.kwin.Script',
      metodo: 'run',
    });
  } finally {
    // KWin reads the file when running it; after that it is no longer needed.
    setTimeout(() => {
      void bus.llamar({ ...KWIN, metodo: 'unloadScript', firma: 's', datos: [nombre] }).catch(() => []);
      void rm(fichero, { force: true });
    }, 2000);
  }
}

/**
 * Hyprland commands in both its languages: now they are Lua (according to the 0.57 documentation), and before
 * they were plain words. `pin` only works for floating windows.
 */
export function ordenesHyprland(titulo: string, activo: boolean): { nuevas: string[][]; viejas: string[][] } {
  const ventana = `title:^(${titulo})$`;
  const lua = (metodo: string, accion: string): string[] => [
    'dispatch',
    `hl.dsp.window.${metodo}({ window = ${JSON.stringify(ventana)}, action = "${accion}" })`,
  ];
  return {
    nuevas: activo ? [lua('float', 'enable'), lua('pin', 'enable')] : [lua('pin', 'disable')],
    viejas: activo
      ? [
          ['dispatch', 'setfloating', ventana],
          ['dispatch', 'pin', ventana],
        ]
      : [],
  };
}

/**
 * `hyprctl` exits successfully even if it does not understand the command: what counts is that it answers
 * "ok".
 */
const hyprctl = (orden: string[]): Promise<void> =>
  new Promise((listo, fallo) => {
    execFile('hyprctl', orden, { timeout: 2000 }, (error, salida) => {
      if (error) fallo(error);
      else if (salida.trim() === 'ok') listo();
      else fallo(new Error(salida.trim().slice(0, 200)));
    });
  });

async function porHyprland(titulo: string, activo: boolean): Promise<void> {
  const { nuevas, viejas } = ordenesHyprland(titulo, activo);
  try {
    for (const orden of nuevas) await hyprctl(orden);
  } catch (error) {
    if (viejas.length === 0) throw error;
    for (const orden of viejas) await hyprctl(orden);
  }
}

/** Keeps the window above the others if the desktop allows it. Returns whether it managed to. */
export async function ponerSiempreVisible(
  ventana: BrowserWindow,
  activo: boolean,
  metodo: MetodoVisible,
  bus: Bus | null,
): Promise<boolean> {
  try {
    if (metodo === 'x11') {
      ventana.setAlwaysOnTop(activo, 'floating');
      ventana.setVisibleOnAllWorkspaces(activo);
      return true;
    }
    if (metodo === 'kwin' && bus) {
      await porKwin(bus, ventana.getTitle(), activo);
      return true;
    }
    if (metodo === 'hyprland') {
      await porHyprland(ventana.getTitle(), activo);
      return true;
    }
  } catch (error) {
    registro.aviso(`could not keep the miniplayer on top (${metodo})`, error);
  }
  return false;
}
