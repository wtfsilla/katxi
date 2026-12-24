import type { Config } from '@shared/config';
import type { Clave } from '@shared/i18n/index';
import { Boton, BotonIcono, Deslizador, Fila, FilaSelector, Icono } from '../components/basics';
import { biblioteca } from '../state/library';
import { cambiarConfig, config, t } from '../state/store';

export function AjustesBiblioteca() {
  const { carpetas, sugerida, escaneo, ilegibles } = biblioteca.value;
  const { audio } = config.value;
  const cambiar = (cambio: Partial<Config['audio']>): void => cambiarConfig({ audio: cambio });
  return (
    <>
      <h3>{t('bib.carpetas')}</h3>
      <p class="nota">{t('bib.resumen')}</p>
      <ul class="carpetas">
        {carpetas.map(({ ruta, accesible }) => (
          <li key={ruta}>
            <Icono nombre="carpeta" lado={18} />
            <span>
              {ruta}
              {!accesible && <small>{t('bib.noAccesible')}</small>}
            </span>
            <BotonIcono
              icono="cerrar"
              lado={16}
              etiqueta={t('bib.quitar', { carpeta: ruta })}
              onClick={() => void window.katxi.pedir('biblioteca:quitar-carpeta', ruta)}
            />
          </li>
        ))}
      </ul>
      <div class="acciones">
        {sugerida && (
          <Boton
            icono="carpeta"
            onClick={() => void window.katxi.pedir('biblioteca:anadir-carpeta', 'sugerida')}
          >
            {t('local.usarSugerida', { carpeta: sugerida.replace(/^\/home\/[^/]+/, '~') })}
          </Boton>
        )}
        <Boton icono="mas" onClick={() => void window.katxi.pedir('biblioteca:anadir-carpeta', 'otra')}>
          {t('local.anadirCarpeta')}
        </Boton>
        {carpetas.length > 0 && (
          <Boton
            icono="recargar"
            deshabilitado={escaneo !== null}
            onClick={() => void window.katxi.pedir('biblioteca:escanear')}
          >
            {t(escaneo ? 'local.buscandoArchivos' : 'bib.escanear')}
          </Boton>
        )}
      </div>
      {ilegibles.total > 0 && (
        <details class="ilegibles">
          <summary>
            {t(ilegibles.total === 1 ? 'bib.ilegibles.uno' : 'bib.ilegibles.otros', { n: ilegibles.total })}
          </summary>
          <p class="nota">{t('bib.ilegibles.nota')}</p>
          <ul>
            {ilegibles.rutas.map((ruta) => (
              <li key={ruta}>{ruta}</li>
            ))}
            {ilegibles.total > ilegibles.rutas.length && <li>…</li>}
          </ul>
        </details>
      )}

      <h3>{t('ajustes.reproduccion')}</h3>
      <FilaSelector
        titulo={t('audio.replayGain')}
        nota={t('audio.replayGain.nota')}
        valor={audio.replayGain}
        opciones={(['auto', 'album', 'pista', 'no'] as const).map(
          (id) => [id, t(`audio.replayGain.${id}` as Clave)] as const,
        )}
        onCambio={(replayGain) => cambiar({ replayGain })}
      />
      {audio.replayGain !== 'no' && (
        <Fila titulo={t('audio.preamplificador')} nota={t('audio.preamplificador.nota')}>
          {({ id }) => (
            <div class="con-valor">
              <Deslizador
                id={id}
                valor={audio.preamplificador}
                min={-12}
                max={12}
                paso={0.5}
                etiqueta={t('audio.preamplificador')}
                texto={`${audio.preamplificador} dB`}
                onMover={(preamplificador) => cambiar({ preamplificador })}
              />
              <output>{`${audio.preamplificador > 0 ? '+' : ''}${audio.preamplificador} dB`}</output>
            </div>
          )}
        </Fila>
      )}
    </>
  );
}
