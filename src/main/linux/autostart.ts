import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { app } from 'electron';
import { ID_APP } from './bus';

/** Entry in `~/.config/autostart`, understood by KDE, GNOME and those using `uwsm` or `dex`. */
export function ficheroAutoarranque(entorno: NodeJS.ProcessEnv = process.env, casa = homedir()): string {
  const config = entorno['XDG_CONFIG_HOME'];
  return join(
    config && isAbsolute(config) ? config : join(casa, '.config'),
    'autostart',
    `${ID_APP}.desktop`,
  );
}

/** Escapes an argument for the `Exec` key of a .desktop file. */
export const protegerExec = (texto: string): string =>
  /^[\w@+=:,./-]+$/.test(texto) ? texto : `"${texto.replace(/(["`$\\])/g, '\\$1').replaceAll('%', '%%')}"`;

export function entradaAutoarranque(orden: readonly string[]): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=katxi',
    'Comment=Reproductor de música',
    `Exec=${orden.map(protegerExec).join(' ')} --hidden`,
    `Icon=${ID_APP}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    // Lets the panel and the tray start first.
    'X-GNOME-Autostart-Delay=3',
    'X-KDE-autostart-after=panel',
    '',
  ].join('\n');
}

/** How to launch this same copy of katxi again. */
export function ordenPropia(): string[] {
  const appimage = process.env['APPIMAGE'];
  if (appimage) return [appimage];
  if (existsSync('/usr/bin/katxi') && process.execPath.startsWith('/opt/katxi/')) return ['/usr/bin/katxi'];
  return app.isPackaged ? [process.execPath] : [process.execPath, app.getAppPath()];
}

export const autoarranqueActivo = (): boolean => existsSync(ficheroAutoarranque());

export function ponerAutoarranque(activo: boolean): void {
  const fichero = ficheroAutoarranque();
  if (!activo) {
    rmSync(fichero, { force: true });
    return;
  }
  mkdirSync(dirname(fichero), { recursive: true });
  writeFileSync(fichero, entradaAutoarranque(ordenPropia()));
}
