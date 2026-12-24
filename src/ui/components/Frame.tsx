import { teclasDe } from '@shared/shortcuts';
import { buscadorAbierto, cambiarConfig, config, idioma, t } from '../state/store';
import { BotonIcono, Icono } from './basics';

/** Strip at the top: moves the window, hides the sidebar and searches. No content lives here. */
export function Marco() {
  const { aspecto, ventana, atajos } = config.value;
  const teclas = teclasDe(atajos.buscador, idioma.value);
  return (
    <div class={`marco ${ventana.barraTitulo === 'integrada' ? 'integrado' : ''}`}>
      <BotonIcono
        icono="lateral"
        etiqueta={t(aspecto.lateralOculta ? 'lateral.mostrar' : 'lateral.ocultar')}
        onClick={() => cambiarConfig({ aspecto: { lateralOculta: !aspecto.lateralOculta } })}
      />
      <button type="button" class="marco-buscar" onClick={() => (buscadorAbierto.value = true)}>
        <Icono nombre="buscar" lado={16} />
        <span>{t('buscar.pista')}</span>
        {teclas.map((tecla) => (
          <kbd key={tecla}>{tecla}</kbd>
        ))}
      </button>
    </div>
  );
}
