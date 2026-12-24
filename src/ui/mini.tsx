import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import './styles/themes.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/mini.css';
import './state/appearance';
import { BotonIcono } from './components/basics';
import { Progreso, Transporte } from './components/PlaybackBar';
import { Caratula } from './components/Cover';
import { seguirTinte } from './state/palette';
import { estado, ordenar, t } from './state/store';

/** Narrow bar or, if stretched downwards, the whole cover with the controls on top. */
function Mini() {
  useEffect(seguirTinte, []);
  const { pista } = estado.value;
  return (
    <main
      class="mini"
      onWheel={(e) => ordenar({ tipo: 'volumen-relativo', delta: e.deltaY < 0 ? 0.05 : -0.05 })}
    >
      <Caratula pista={pista} lado={320} clase="mini-caratula" />
      <div class="mini-cuerpo">
        <div class="mini-texto">
          <p title={pista?.titulo}>{pista?.titulo ?? t('rep.nada')}</p>
          <p title={pista?.artista}>{pista?.artista}</p>
        </div>
        <Transporte compacto />
      </div>
      <Progreso />
      <div class="mini-ventana">
        <BotonIcono
          icono="abrir"
          lado={14}
          etiqueta={t('mini.abrirKatxi')}
          onClick={() => void window.katxi.pedir('ventana:mostrar', '')}
        />
        <BotonIcono
          icono="cerrar"
          lado={14}
          etiqueta={t('comun.cerrar')}
          onClick={() => void window.katxi.pedir('mini:alternar')}
        />
      </div>
    </main>
  );
}

const raiz = document.getElementById('raiz');
if (raiz) render(<Mini />, raiz);
