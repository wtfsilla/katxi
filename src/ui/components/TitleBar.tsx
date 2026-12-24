import {
  alternarPanel,
  config,
  estado,
  irA,
  miniAbierto,
  panelVisible,
  ruta,
  t,
  volver,
} from '../state/store';
import { BotonIcono } from './basics';
import { BotonFavorita, Progreso, ProgresoConTiempos, Tiempos, Transporte, Volumen } from './PlaybackBar';
import { BotonLista } from './PlaylistButton';
import { Caratula } from './Cover';
import { BotonTemporizador } from './SleepTimer';

/** Bottom bar of the main window. */
export function BarraPrincipal() {
  const { pista } = estado.value;
  const enGrande = ruta.value === 'reproduciendo';
  const enLinea = config.value.aspecto.progreso === 'linea';
  return (
    <footer class="barra" aria-label={t('rep.barra')}>
      <div class="barra-inicio">
        <button
          type="button"
          class="barra-abrir"
          aria-label={t('nav.reproduciendo')}
          aria-expanded={enGrande}
          onClick={() => (enGrande ? volver() : irA('reproduciendo'))}
        >
          <Caratula pista={pista} lado={58} clase="barra-caratula" />
        </button>
        <div class="barra-pista">
          <p class="barra-titulo" title={pista?.titulo}>
            {pista?.titulo ?? t('rep.nada')}
            {pista?.explicita && (
              <abbr class="explicita" title={t('rep.explicita')}>
                E
              </abbr>
            )}
          </p>
          <p class="barra-artista" title={pista ? `${pista.artista}, ${pista.album}` : undefined}>
            {pista ? pista.artista : t('rep.nada.texto')}
          </p>
          {enLinea && <Tiempos />}
        </div>
        <BotonFavorita />
        <BotonLista />
      </div>
      {enLinea ? (
        <>
          <Progreso />
          <Transporte />
        </>
      ) : (
        <div class="barra-centro">
          <Transporte />
          <ProgresoConTiempos />
        </div>
      )}
      <div class="barra-extra">
        <BotonIcono
          icono="letra"
          etiqueta={t('letras.titulo')}
          activo={panelVisible('letras')}
          onClick={() => alternarPanel('letras')}
        />
        <BotonIcono
          icono="cola"
          etiqueta={t('cola.titulo')}
          activo={panelVisible('cola')}
          onClick={() => alternarPanel('cola')}
        />
        <BotonTemporizador />
        <BotonIcono
          clase="prescindible"
          icono="mini"
          lado={18}
          etiqueta={t('mini.titulo')}
          activo={miniAbierto.value}
          onClick={() => void window.katxi.pedir('mini:alternar')}
        />
        <Volumen />
      </div>
    </footer>
  );
}
