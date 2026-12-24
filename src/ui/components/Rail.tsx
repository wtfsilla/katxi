import type { Clave } from '@shared/i18n/index';
import type { Ruta } from '../state/store';
import { buscadorAbierto, irA, ruta, t } from '../state/store';
import { listasEnLateral } from '../state/apple-playlists';
import { Icono } from './basics';
import type { NombreIcono } from './icons';
import { ListasLateral } from './SidebarPlaylists';

const DESTINOS: { ruta: Ruta; icono: NombreIcono; texto: Clave; alFinal?: boolean }[] = [
  { ruta: 'apple', icono: 'nota', texto: 'nav.apple' },
  { ruta: 'local', icono: 'carpetaMusica', texto: 'nav.local' },
  { ruta: 'reproduciendo', icono: 'reproduciendo', texto: 'nav.sonando' },
  { ruta: 'estadisticas', icono: 'estadisticas', texto: 'nav.escuchado' },
  { ruta: 'ajustes', icono: 'ajustes', texto: 'nav.ajustes', alFinal: true },
];

/** Main navigation: as wide as the bar is tall, so that the cover closes the corner. */
export function Riel() {
  return (
    <nav class="riel" aria-label={t('nav.principal')}>
      <button type="button" class="riel-destino" onClick={() => (buscadorAbierto.value = true)}>
        <Icono nombre="buscar" lado={22} />
        <span>{t('apple.buscar')}</span>
      </button>
      {DESTINOS.map((destino) => [
        destino.alFinal && listasEnLateral.value && <ListasLateral key="listas" />,
        <button
          key={destino.ruta}
          type="button"
          class={`riel-destino ${destino.alFinal ? 'al-final' : ''}`}
          aria-current={ruta.value === destino.ruta ? 'page' : undefined}
          onClick={() => irA(destino.ruta)}
        >
          <Icono nombre={destino.icono} lado={22} />
          <span>{t(destino.texto)}</span>
        </button>,
      ])}
    </nav>
  );
}
