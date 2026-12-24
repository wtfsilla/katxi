import type { Clave } from '@shared/i18n/index';
import { avisos, cerrarAviso, t } from '../state/store';
import { BotonIcono, Icono } from './basics';

/** Short notices above the playback bar. The screen reader reads them without stealing the focus. */
export function Avisos() {
  return (
    <div class="avisos" role="status" aria-live="polite">
      {avisos.value.map((aviso) => (
        <div key={aviso.id} class={`aviso aviso-${aviso.tipo}`}>
          <Icono
            nombre={aviso.tipo === 'info' ? 'info' : aviso.tipo === 'aviso' ? 'alerta' : 'error'}
            lado={18}
          />
          <p>{t(aviso.clave as Clave, aviso.datos)}</p>
          <BotonIcono
            icono="cerrar"
            lado={16}
            etiqueta={t('aviso.cerrar')}
            onClick={() => cerrarAviso(aviso.id)}
          />
        </div>
      ))}
    </div>
  );
}
