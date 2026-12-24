import { computed, effect } from '@preact/signals';
import { render } from 'preact';
import './styles/themes.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/screens.css';
import './styles/statistics.css';
import './styles/local.css';
import './styles/playback.css';
import './state/actions';
import './state/appearance';
import { Avisos } from './components/Toasts';
import { BarraPrincipal } from './components/TitleBar';
import { Buscador } from './components/QuickSearch';
import { DialogoTexto } from './components/TextDialog';
import { Marco } from './components/Frame';
import { Menu } from './components/Menu';
import { PanelLateral } from './components/SidePanel';
import { Riel } from './components/Rail';
import './state/drag';
import { seguirTinte, tenido } from './state/palette';
import { config, ruta } from './state/store';
import { PantallaAjustes } from './screens/Settings';
import { PantallaApple } from './screens/Apple';
import { PantallaEstadisticas } from './screens/Statistics';
import { PantallaLocal } from './screens/Local';
import { PantallaReproduciendo } from './screens/NowPlaying';

const PANTALLAS = {
  apple: PantallaApple,
  local: PantallaLocal,
  reproduciendo: PantallaReproduciendo,
  estadisticas: PantallaEstadisticas,
  ajustes: PantallaAjustes,
};

/** Getting the color out of a cover costs little, but it is only done if it will be seen. */
const usaTinte = computed(() => {
  const { tinte, origenAcento } = config.value.aspecto;
  const siempre = tinte === 'siempre' || origenAcento === 'caratula';
  return siempre || (tinte === 'sonando' && ruta.value === 'reproduciendo');
});
effect(() => (usaTinte.value ? seguirTinte() : undefined));

function App() {
  const Pantalla = PANTALLAS[ruta.value];
  return (
    <div class="app" data-pantalla={ruta.value} data-tinte={tenido.value}>
      <Marco />
      {!config.value.aspecto.lateralOculta && <Riel />}
      <Pantalla />
      {ruta.value !== 'reproduciendo' && <PanelLateral />}
      <Avisos />
      <BarraPrincipal />
      <Buscador />
      <Menu />
      <DialogoTexto />
    </div>
  );
}

const raiz = document.getElementById('raiz');
if (raiz) render(<App />, raiz);
