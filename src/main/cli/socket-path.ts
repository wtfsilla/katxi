import { join } from 'node:path';

export const rutaSocket = (carpeta: string): string => join(carpeta, 'control.sock');
