import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Config } from '@shared/config';
import type { Clave } from '@shared/i18n/index';
import type { EstadoExtras } from '@shared/types';
import { DISCORD_APLICACION } from '@shared/types';
import { Boton, FilaInterruptor, FilaSelector, Icono } from '../components/basics';
import { PasoEnlace, Pasos } from '../components/Steps';
import { cambiarConfig, config, t } from '../state/store';

const cambiar = (extras: Partial<Config['extras']>): void => cambiarConfig({ extras });

function Campo(props: {
  etiqueta: string;
  valor: string;
  secreto?: boolean;
  onCambio: (valor: string) => void;
}) {
  const comunes = {
    class: 'texto',
    autocomplete: 'off',
    spellcheck: false,
    value: props.valor,
    onInput: (e: { currentTarget: HTMLInputElement }) => props.onCambio(e.currentTarget.value.trim()),
  } as const;
  return (
    <label class="campo">
      <span>{props.etiqueta}</span>
      {props.secreto ? <input type="password" {...comunes} /> : <input type="text" {...comunes} />}
    </label>
  );
}

function Conectado({
  usuario,
  pendientes,
  onSalir,
}: {
  usuario: string;
  pendientes: number;
  onSalir: () => void;
}) {
  return (
    <div class="cuenta">
      <Icono nombre="correcto" lado={18} />
      <span>
        {t('extras.conectadoComo', { usuario })}
        {pendientes > 0 && (
          <small>
            {t(pendientes === 1 ? 'extras.pendientes.uno' : 'extras.pendientes.otros', { n: pendientes })}
          </small>
        )}
      </span>
      <Boton onClick={onSalir}>{t('extras.desconectar')}</Boton>
    </div>
  );
}

function Lastfm({ estado }: { estado: EstadoExtras['lastfm'] }) {
  const { lastfm, lastfmUsuario } = config.value.extras;
  const clave = useSignal('');
  const secreto = useSignal('');
  const paso = useSignal<'claves' | 'esperando' | 'clave-no-valida' | 'sin-red' | 'sin-cartera' | 'error'>(
    'claves',
  );
  const esperando = paso.value === 'esperando';

  // It is checked on returning from the browser, without asking every few seconds.
  useEffect(() => {
    if (!esperando) return;
    const comprobar = (): void =>
      void window.katxi.pedir('lastfm:completar').then((r) => {
        if (r !== 'esperando') paso.value = r === 'conectado' ? 'claves' : 'error';
      });
    window.addEventListener('focus', comprobar);
    return () => window.removeEventListener('focus', comprobar);
  }, [esperando]);

  if (estado.conectado) {
    return (
      <>
        <FilaInterruptor
          titulo={t('extras.lastfm')}
          nota={t('extras.lastfm.nota')}
          activo={lastfm}
          onCambio={(activo) => cambiar({ lastfm: activo })}
        />
        <Conectado
          usuario={lastfmUsuario}
          pendientes={estado.pendientes}
          onSalir={() => void window.katxi.pedir('lastfm:desconectar')}
        />
      </>
    );
  }
  const valida = /^[0-9a-f]{32}$/i;
  const listo = valida.test(clave.value) && valida.test(secreto.value);
  return (
    <div class="servicio">
      <h3>{t('extras.lastfm')}</h3>
      <p class="nota">{t('extras.lastfm.nota')}</p>
      <Pasos>
        <PasoEnlace texto={t('extras.lastfm.paso1')} pagina="lastfm" />
        <li>{t('extras.lastfm.paso2')}</li>
        <li>{t('extras.lastfm.paso3')}</li>
      </Pasos>
      <Campo etiqueta={t('extras.lastfm.clave')} valor={clave.value} onCambio={(v) => (clave.value = v)} />
      <Campo
        etiqueta={t('extras.lastfm.secreto')}
        valor={secreto.value}
        secreto
        onCambio={(v) => (secreto.value = v)}
      />
      {paso.value !== 'claves' && (
        <p class={esperando ? 'nota' : 'fallo'} role="status">
          {t(`extras.${paso.value}` as Clave)}
        </p>
      )}
      <div class="acciones">
        <Boton
          principal
          deshabilitado={!listo}
          onClick={() =>
            void window.katxi
              .pedir('lastfm:conectar', { clave: clave.value, secreto: secreto.value })
              .then((r) => (paso.value = r))
          }
        >
          {t('extras.conectar')}
        </Boton>
        {esperando && (
          <Boton
            onClick={() =>
              void window.katxi.pedir('lastfm:completar').then((r) => {
                if (r === 'error') paso.value = 'error';
              })
            }
          >
            {t('extras.yaAutorizado')}
          </Boton>
        )}
      </div>
    </div>
  );
}

function Listenbrainz({ estado }: { estado: EstadoExtras['listenbrainz'] }) {
  const { listenbrainz, listenbrainzUsuario } = config.value.extras;
  const token = useSignal('');
  const fallo = useSignal<Clave | null>(null);
  if (estado.conectado) {
    return (
      <>
        <FilaInterruptor
          titulo={t('extras.listenbrainz')}
          nota={t('extras.listenbrainz.nota')}
          activo={listenbrainz}
          onCambio={(activo) => cambiar({ listenbrainz: activo })}
        />
        <Conectado
          usuario={listenbrainzUsuario}
          pendientes={estado.pendientes}
          onSalir={() => void window.katxi.pedir('listenbrainz:desconectar')}
        />
      </>
    );
  }
  return (
    <div class="servicio">
      <h3>{t('extras.listenbrainz')}</h3>
      <p class="nota">{t('extras.listenbrainz.nota')}</p>
      <Pasos>
        <PasoEnlace texto={t('extras.listenbrainz.paso1')} pagina="listenbrainz" />
        <li>{t('extras.listenbrainz.paso2')}</li>
      </Pasos>
      <Campo
        etiqueta={t('extras.listenbrainz.token')}
        valor={token.value}
        secreto
        onCambio={(v) => (token.value = v)}
      />
      {fallo.value && (
        <p class="fallo" role="status">
          {t(fallo.value)}
        </p>
      )}
      <div class="acciones">
        <Boton
          principal
          deshabilitado={token.value.length < 8}
          onClick={() =>
            void window.katxi
              .pedir('listenbrainz:conectar', token.value)
              .then((r) => (fallo.value = r === 'conectado' ? null : (`extras.${r}` as Clave)))
          }
        >
          {t('extras.conectar')}
        </Boton>
      </div>
    </div>
  );
}

const ESTADO_DISCORD = {
  'falta-id': { icono: 'info', texto: 'extras.discord.faltaId' },
  'sin-discord': { icono: 'alerta', texto: 'extras.discord.sinDiscord' },
  rechazado: { icono: 'alerta', texto: 'extras.discord.rechazado' },
  conectado: { icono: 'correcto', texto: 'extras.discord.conectado' },
} as const;

function Discord({ estado }: { estado: EstadoExtras['discord'] }) {
  const { discord, discordAplicacion, discordBoton, discordMuestra } = config.value.extras;
  const situacion = estado === 'apagado' ? null : ESTADO_DISCORD[estado];
  return (
    <>
      <FilaInterruptor
        titulo={t('extras.discord')}
        nota={t('extras.discord.nota')}
        activo={discord}
        onCambio={(activo) => cambiar({ discord: activo })}
      />
      {discord && (
        <div class="servicio">
          {situacion && (
            <p class={`resumen resumen-${estado === 'conectado' ? 'bien' : 'mal'}`} role="status">
              <Icono nombre={situacion.icono} lado={18} />
              {t(situacion.texto)}
            </p>
          )}
          {!DISCORD_APLICACION && (
            <>
              <Pasos>
                <PasoEnlace texto={t('extras.discord.paso1')} pagina="discord" />
                <li>{t('extras.discord.paso2')}</li>
                <li>{t('extras.discord.paso3')}</li>
              </Pasos>
              <Campo
                etiqueta={t('extras.discord.id')}
                valor={discordAplicacion}
                onCambio={(v) => /^\d{0,25}$/.test(v) && cambiar({ discordAplicacion: v })}
              />
            </>
          )}
          <FilaSelector
            titulo={t('extras.discord.muestra')}
            nota={t('extras.discord.muestra.nota')}
            valor={discordMuestra}
            opciones={(['katxi', 'cancion', 'artista'] as const).map(
              (que) => [que, t(`extras.discord.muestra.${que}`)] as const,
            )}
            onCambio={(muestra) => cambiar({ discordMuestra: muestra })}
          />
          <FilaInterruptor
            titulo={t('extras.discord.boton')}
            activo={discordBoton}
            onCambio={(activo) => cambiar({ discordBoton: activo })}
          />
          <p class="nota">{t('extras.discord.privacidad')}</p>
        </div>
      )}
    </>
  );
}

export function AjustesServicios() {
  const estado = useSignal<EstadoExtras | null>(null);
  useEffect(() => {
    void window.katxi.pedir('extras:leer').then((dato) => (estado.value = dato));
    return window.katxi.alRecibir('extras', (dato) => (estado.value = dato));
  }, []);
  if (!estado.value) return null;
  return (
    <>
      <FilaInterruptor
        titulo={t('extras.estadisticas')}
        nota={t('extras.estadisticas.nota')}
        activo={config.value.extras.estadisticas}
        onCambio={(estadisticas) => cambiar({ estadisticas })}
      />
      <Discord estado={estado.value.discord} />
      <Lastfm estado={estado.value.lastfm} />
      <Listenbrainz estado={estado.value.listenbrainz} />
    </>
  );
}
