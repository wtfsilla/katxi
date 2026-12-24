import { panelLateral, t } from '../state/store';
import { BotonIcono } from './basics';
import { Encabezado } from './Header';
import { Cola } from './Queue';
import { Letras } from './Lyrics';

/** Queue or lyrics beside any screen. It shrinks the content instead of covering it. */
export function PanelLateral() {
  const panel = panelLateral.value;
  if (!panel) return null;
  return (
    <aside class="panel-lateral tarjeta" aria-label={t(`${panel}.titulo`)}>
      <Encabezado>
        <h2>{t(`${panel}.titulo`)}</h2>
        <BotonIcono
          icono="cerrar"
          lado={18}
          etiqueta={t('comun.cerrar')}
          onClick={() => (panelLateral.value = null)}
        />
      </Encabezado>
      {panel === 'cola' ? <Cola /> : <Letras />}
    </aside>
  );
}
