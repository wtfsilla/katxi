import { app } from 'electron';
import { join } from 'node:path';

/** The `assets/` folder, both in development and inside the package. */
export const recurso = (...partes: string[]): string =>
  join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'assets', ...partes);

/** The `out/` folder with what `npm run build` generates. */
export const compilado = (...partes: string[]): string => join(app.getAppPath(), 'out', ...partes);
