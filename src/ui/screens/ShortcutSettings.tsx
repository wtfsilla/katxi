import { Fragment } from 'preact';
import { useSignal } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { AccionAtajo } from '@shared/shortcuts';
import {
  ACCIONES_ATAJO,
  ATAJOS_INICIALES,
  TEXTO_ATAJO,
  accionDe,
  combinacion,
  teclasDe,
} from '@shared/shortcuts';
import { suspenderAtajos } from '../state/actions';
import { cambiarConfig, config, mostrarAviso, t, idioma } from '../state/store';
import { Boton } from '../components/basics';

export function AjustesAtajos() {
  const grabando = useSignal<AccionAtajo | null>(null);
  const { atajos } = config.value;

  // Before painting: that way not even a very quick key press escapes.
  useLayoutEffect(() => {
    const accion = grabando.value;
    if (!accion) return;
    suspenderAtajos(true);
    const oir = (evento: KeyboardEvent): void => {
      evento.preventDefault();
      evento.stopPropagation();
      if (evento.code === 'Escape') {
        grabando.value = null;
        return;
      }
      const nuevo =
        evento.code === 'Backspace'
          ? ''
          : combinacion({
              codigo: evento.code,
              ctrl: evento.ctrlKey,
              alt: evento.altKey,
              mayus: evento.shiftKey,
              meta: evento.metaKey,
            });
      if (nuevo === null) return;
      // Two actions with the same keys: the last one wins and a notice is given.
      const otra = accionDe(atajos, nuevo);
      const cambio: Partial<typeof atajos> = { [accion]: nuevo };
      if (otra && otra !== accion) {
        cambio[otra] = '';
        mostrarAviso({ tipo: 'aviso', clave: 'atajos.repetido', datos: { accion: t(TEXTO_ATAJO[otra]) } });
      }
      cambiarConfig({ atajos: cambio });
      grabando.value = null;
    };
    document.addEventListener('keydown', oir, true);
    return () => {
      document.removeEventListener('keydown', oir, true);
      suspenderAtajos(false);
    };
  }, [grabando.value]);

  return (
    <>
      <p class="nota">{t('atajos.nota')}</p>
      <dl class="lista-atajos">
        {ACCIONES_ATAJO.map((accion) => {
          const nombre = t(TEXTO_ATAJO[accion]);
          const teclas = teclasDe(atajos[accion], idioma.value);
          return (
            <div key={accion}>
              <dt>{nombre}</dt>
              <dd>
                <button
                  type="button"
                  class={`atajo-tecla ${grabando.value === accion ? 'grabando' : ''}`}
                  aria-label={`${t('atajos.cambiar', { accion: nombre })}: ${teclas.join(' ') || t('atajos.ninguno')}`}
                  onClick={() => (grabando.value = grabando.value === accion ? null : accion)}
                  onBlur={() => {
                    if (grabando.value === accion) grabando.value = null;
                  }}
                >
                  {grabando.value === accion
                    ? t('atajos.pulsa')
                    : teclas.length > 0
                      ? teclas.map((tecla, i) => (
                          // The space is not visible, but it separates the keys for a screen reader.
                          <Fragment key={tecla}>
                            {i > 0 && ' '}
                            <kbd>{tecla}</kbd>
                          </Fragment>
                        ))
                      : t('atajos.ninguno')}
                </button>
              </dd>
            </div>
          );
        })}
      </dl>
      <div class="acciones">
        <Boton icono="recargar" onClick={() => cambiarConfig({ atajos: { ...ATAJOS_INICIALES } })}>
          {t('atajos.restaurar')}
        </Boton>
      </div>
    </>
  );
}
