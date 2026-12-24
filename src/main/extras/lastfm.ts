import { createHash } from 'node:crypto';
import type { Secretos } from './secrets';
import type { Apunte, PedirHttp, Resultado, ServicioEscuchas } from './service';

export const URL_LASTFM = 'https://ws.audioscrobbler.com/2.0/';

/** API signature: parameters in alphabetical order, the secret at the end and MD5. */
export function firmar(parametros: Record<string, string>, secreto: string): string {
  const texto = Object.keys(parametros)
    .sort()
    .map((clave) => `${clave}${parametros[clave]}`)
    .join('');
  return createHash('md5').update(`${texto}${secreto}`, 'utf8').digest('hex');
}

/**
 * Errors about the service and not about the scrobble: 8 internal failure, 11 and 16 out of service, 29 too
 * many requests, 10 and 26 invalid or suspended key.
 */
const PASAJEROS = new Set([8, 10, 11, 16, 26, 29]);
const SESION_CADUCADA = 9;

class ErrorLastfm extends Error {
  constructor(
    readonly codigo: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const datosDe = (a: Apunte, sufijo = ''): Record<string, string> => ({
  [`artist${sufijo}`]: a.artista,
  [`track${sufijo}`]: a.titulo,
  ...(a.album ? { [`album${sufijo}`]: a.album } : {}),
  ...(a.artistaAlbum && a.artistaAlbum !== a.artista ? { [`albumArtist${sufijo}`]: a.artistaAlbum } : {}),
  ...(a.duracionMs > 0 ? { [`duration${sufijo}`]: String(Math.round(a.duracionMs / 1000)) } : {}),
  ...(a.numero ? { [`trackNumber${sufijo}`]: String(a.numero) } : {}),
});

/** Last.fm with the user's own API keys. */
export class Lastfm implements ServicioEscuchas {
  readonly nombre = 'lastfm';
  readonly maximo = 50;

  constructor(
    private readonly secretos: Secretos,
    private readonly pedir: PedirHttp,
    private readonly base = URL_LASTFM,
  ) {}

  async listo(): Promise<boolean> {
    return ['lastfm-clave', 'lastfm-secreto', 'lastfm-sesion'].every((s) =>
      this.secretos.tiene(s as 'lastfm-clave'),
    );
  }

  /** First step: a token and the page where permission is granted, in the usual browser. */
  async pedirPermiso(): Promise<{ ficha: string; direccion: string }> {
    const { token } = (await this.#llamar('auth.getToken', {}, false)) as { token?: string };
    if (!token) throw new Error('Last.fm gave no token');
    const clave = (await this.secretos.obtener('lastfm-clave')) ?? '';
    const direccion = new URL('https://www.last.fm/api/auth/');
    direccion.searchParams.set('api_key', clave);
    direccion.searchParams.set('token', token);
    return { ficha: token, direccion: direccion.href };
  }

  /** Second step: exchanges the approved token for a session. Null if not approved yet. */
  async completar(ficha: string): Promise<string | null> {
    try {
      const { session } = (await this.#llamar('auth.getSession', { token: ficha }, false)) as {
        session?: { name?: string; key?: string };
      };
      if (!session?.key) return null;
      await this.secretos.guardar('lastfm-sesion', session.key);
      return session.name ?? '';
    } catch (error) {
      // 14: the token is not authorized yet.
      if (error instanceof ErrorLastfm && error.codigo === 14) return null;
      throw error;
    }
  }

  async sonando(apunte: Apunte): Promise<void> {
    await this.#llamar('track.updateNowPlaying', datosDe(apunte));
  }

  async enviar(apuntes: readonly Apunte[]): Promise<Resultado> {
    const datos = Object.assign(
      {},
      ...apuntes.map((a, i) => ({ ...datosDe(a, `[${i}]`), [`timestamp[${i}]`]: String(a.momento) })),
    ) as Record<string, string>;
    try {
      await this.#llamar('track.scrobble', datos);
      return 'enviado';
    } catch (error) {
      if (!(error instanceof ErrorLastfm)) return 'reintentar';
      if (error.codigo === SESION_CADUCADA) return 'sesion-caducada';
      return PASAJEROS.has(error.codigo) ? 'reintentar' : 'rechazado';
    }
  }

  async #llamar(metodo: string, datos: Record<string, string>, conSesion = true): Promise<unknown> {
    const [clave, secreto, sesion] = await Promise.all([
      this.secretos.obtener('lastfm-clave'),
      this.secretos.obtener('lastfm-secreto'),
      conSesion ? this.secretos.obtener('lastfm-sesion') : null,
    ]);
    if (!clave || !secreto || (conSesion && !sesion)) throw new Error('Last.fm is not set up');
    const parametros: Record<string, string> = {
      ...datos,
      method: metodo,
      api_key: clave,
      ...(sesion ? { sk: sesion } : {}),
    };
    const cuerpo = new URLSearchParams({
      ...parametros,
      api_sig: firmar(parametros, secreto),
      format: 'json',
    });
    const respuesta = await this.pedir(this.base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo.toString(),
    });
    // Last.fm also sends its codes with HTTP error statuses: the body is looked at first.
    const contenido = (await respuesta.json()) as { error?: number; message?: string };
    if (contenido.error) throw new ErrorLastfm(contenido.error, contenido.message ?? '');
    if (!respuesta.ok) throw new Error(`Last.fm answered ${respuesta.status}`);
    return contenido;
  }
}
