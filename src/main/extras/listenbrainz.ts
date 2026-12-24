import type { Secretos } from './secrets';
import type { Apunte, PedirHttp, Resultado, ServicioEscuchas } from './service';

export const URL_LISTENBRAINZ = 'https://api.listenbrainz.org';

const cuerpoDe = (a: Apunte, version: string, conMomento: boolean): object => ({
  ...(conMomento ? { listened_at: a.momento } : {}),
  track_metadata: {
    artist_name: a.artista,
    track_name: a.titulo,
    ...(a.album ? { release_name: a.album } : {}),
    additional_info: {
      media_player: 'katxi',
      submission_client: 'katxi',
      submission_client_version: version,
      ...(a.duracionMs > 0 ? { duration_ms: Math.round(a.duracionMs) } : {}),
      ...(a.numero ? { tracknumber: a.numero } : {}),
      ...(a.fuente === 'apple' ? { music_service: 'music.apple.com' } : {}),
      ...(a.url ? { origin_url: a.url } : {}),
    },
  },
});

/** ListenBrainz: only the user token is needed, copied from its website. */
export class Listenbrainz implements ServicioEscuchas {
  readonly nombre = 'listenbrainz';
  readonly maximo = 100;

  constructor(
    private readonly secretos: Secretos,
    private readonly pedir: PedirHttp,
    private readonly version: string,
    private readonly base = URL_LISTENBRAINZ,
  ) {}

  async listo(): Promise<boolean> {
    return this.secretos.tiene('listenbrainz-token');
  }

  /** Checks a token. Returns the user name, or null if it is not valid. */
  async validar(token: string): Promise<string | null> {
    const respuesta = await this.pedir(`${this.base}/1/validate-token`, {
      headers: { Authorization: `Token ${token}` },
    });
    const { valid, user_name: usuario } = (await respuesta.json()) as { valid?: boolean; user_name?: string };
    return valid ? (usuario ?? '') : null;
  }

  async sonando(apunte: Apunte): Promise<void> {
    await this.#mandar('playing_now', [apunte]);
  }

  async enviar(apuntes: readonly Apunte[]): Promise<Resultado> {
    try {
      const estado = await this.#mandar(apuntes.length === 1 ? 'single' : 'import', apuntes);
      if (estado >= 200 && estado < 300) return 'enviado';
      if (estado === 401) return 'sesion-caducada';
      return estado === 429 || estado >= 500 ? 'reintentar' : 'rechazado';
    } catch {
      return 'reintentar';
    }
  }

  async #mandar(tipo: 'playing_now' | 'single' | 'import', apuntes: readonly Apunte[]): Promise<number> {
    const token = await this.secretos.obtener('listenbrainz-token');
    if (!token) throw new Error('ListenBrainz is not set up');
    const respuesta = await this.pedir(`${this.base}/1/submit-listens`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listen_type: tipo,
        payload: apuntes.map((a) => cuerpoDe(a, this.version, tipo !== 'playing_now')),
      }),
    });
    return respuesta.status;
  }
}
