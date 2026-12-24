import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseFile } from 'music-metadata';

/** `song.lrc` next to `song.flac` or, failing that, the lyrics stored inside the file. */
export async function letraDeArchivo(ruta: string): Promise<string | null> {
  const base = ruta.slice(0, ruta.length - extname(ruta).length);
  const aparte = await readFile(`${base}.lrc`, 'utf8').catch(() => null);
  if (aparte?.trim()) return aparte;
  try {
    const { common } = await parseFile(ruta, { duration: false, skipCovers: true });
    const [letra] = common.lyrics ?? [];
    if (letra?.syncText?.length) {
      return letra.syncText.map(({ timestamp, text }) => `${marcaLrc(timestamp ?? 0)}${text}`).join('\n');
    }
    return letra?.text?.trim() || null;
  } catch {
    return null;
  }
}

export function marcaLrc(ms: number): string {
  const minutos = String(Math.floor(ms / 60_000)).padStart(2, '0');
  const segundos = ((ms % 60_000) / 1000).toFixed(2).padStart(5, '0');
  return `[${minutos}:${segundos}]`;
}
