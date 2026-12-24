import { useEffect, useRef } from 'preact/hooks';
import type { DestinoApple } from '@shared/ipc';
import { apple, t } from '../state/store';
import { foto, observarHueco } from '../state/apple-view';
import { Boton, BotonIcono, Icono } from '../components/basics';
import { Encabezado } from '../components/Header';
import type { NombreIcono } from '../components/icons';

const navegar = (destino: DestinoApple): void => void window.katxi.pedir('apple:navegar', destino);

const SECCIONES: { destino: DestinoApple; icono: NombreIcono; ruta: RegExp }[] = [
  { destino: 'inicio', icono: 'inicio', ruta: /\/(home|listen-now)$/ },
  { destino: 'novedades', icono: 'novedades', ruta: /\/(new|browse)$/ },
  { destino: 'radio', icono: 'radio', ruta: /\/radio/ },
  { destino: 'biblioteca', icono: 'biblioteca', ruta: /\/library\// },
  { destino: 'buscar', icono: 'buscar', ruta: /\/search/ },
];

/** Strip with the one thing preventing full songs from playing, if any. */
function Aviso() {
  const { gancho, sesionIniciada, soloMuestras, widevine } = apple.value;
  if (gancho === 'degradado') {
    return (
      <div class="franja franja-aviso" role="status">
        <Icono nombre="alerta" lado={18} />
        <p>{t('apple.aviso.degradado')}</p>
        <Boton onClick={() => navegar('recargar')}>{t('apple.recargar')}</Boton>
      </div>
    );
  }
  if (gancho !== 'conectado') return null;
  if (sesionIniciada && (widevine === 'error' || widevine === 'no-disponible')) {
    return (
      <div class="franja franja-aviso" role="status">
        <Icono nombre="alerta" lado={18} />
        <p>{t(widevine === 'error' ? 'apple.aviso.widevine' : 'apple.aviso.sinWidevine')}</p>
        {widevine === 'error' && (
          <Boton principal onClick={() => void window.katxi.pedir('sistema:reiniciar')}>
            {t('apple.reiniciar')}
          </Boton>
        )}
      </div>
    );
  }
  if (sesionIniciada && !soloMuestras) return null;
  return (
    <div class="franja" role="status">
      <Icono nombre="info" lado={18} />
      <p>{t(sesionIniciada ? 'apple.aviso.muestras' : 'apple.aviso.sesion')}</p>
      {!sesionIniciada && (
        <Boton principal onClick={() => navegar('iniciar-sesion')}>
          {t('apple.iniciarSesion')}
        </Boton>
      )}
    </div>
  );
}

function SinConexion() {
  return (
    <div class="vacio">
      <Icono nombre="alerta" lado={40} />
      <h2>{t('apple.sinConexion.titulo')}</h2>
      <p>{t('apple.sinConexion.texto')}</p>
      <Boton principal icono="recargar" onClick={() => navegar('recargar')}>
        {t('apple.reintentar')}
      </Boton>
    </div>
  );
}

export function PantallaApple() {
  const hueco = useRef<HTMLDivElement>(null);
  const { puedeAtras, puedeAdelante, url, errorCarga, gancho, widevine } = apple.value;

  useEffect(() => (hueco.current ? observarHueco(hueco.current) : undefined), []);
  // If the connection comes back, it retries by itself.
  useEffect(() => {
    if (errorCarga === null) return;
    const reintentar = (): void => navegar('recargar');
    window.addEventListener('online', reintentar);
    return () => window.removeEventListener('online', reintentar);
  }, [errorCarga]);

  return (
    <main class="pantalla tarjeta pantalla-apple">
      <Encabezado titulo={t('nav.apple')} oculto compacto>
        <nav class="grupo" aria-label={t('apple.navegacion')}>
          <BotonIcono
            icono="atras"
            etiqueta={t('apple.atras')}
            deshabilitado={!puedeAtras}
            onClick={() => navegar('atras')}
          />
          <BotonIcono
            icono="adelante"
            etiqueta={t('apple.adelante')}
            deshabilitado={!puedeAdelante}
            onClick={() => navegar('adelante')}
          />
          <BotonIcono
            icono="recargar"
            etiqueta={t('apple.recargar')}
            lado={18}
            onClick={() => navegar('recargar')}
          />
        </nav>
        <nav class="pestanas" aria-label={t('nav.apple')}>
          {SECCIONES.map(({ destino, icono, ruta }) => (
            <button
              key={destino}
              type="button"
              class="pestana"
              aria-current={url && ruta.test(url) ? 'page' : undefined}
              onClick={() => navegar(destino)}
            >
              <Icono nombre={icono} lado={16} />
              <span>{t(`apple.${destino}` as 'apple.inicio')}</span>
            </button>
          ))}
        </nav>
      </Encabezado>
      <Aviso />
      <div class="hueco-apple" ref={hueco}>
        {errorCarga !== null ? (
          <SinConexion />
        ) : foto.value ? (
          <img src={foto.value} alt="" />
        ) : (
          gancho === 'cargando' && (
            <p class="cargando">{t(widevine === 'instalando' ? 'apple.instalando' : 'apple.cargando')}</p>
          )
        )}
      </div>
    </main>
  );
}
