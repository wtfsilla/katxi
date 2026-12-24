import type { Pista } from '@shared/types';
import { BotonIcono, Icono } from '../components/basics';
import { Encabezado } from '../components/Header';
import { Caratula } from '../components/Cover';
import { Cola } from '../components/Queue';
import { Letras } from '../components/Lyrics';
import { irAlAlbum, irAlArtista, tienePagina } from '../state/navigate';
import { textoCalidad } from '../state/texts';
import { alternarPanel, config, estado, t, volver } from '../state/store';

const PANELES = [
  { id: 'letras', icono: 'letra' },
  { id: 'cola', icono: 'cola' },
] as const;

function Ir(props: { a: (pista: Pista) => Promise<void>; pista: Pista; texto: string; etiqueta: string }) {
  const { a, pista, texto, etiqueta } = props;
  if (!tienePagina(pista)) return <>{texto}</>;
  return (
    <button type="button" class="enlace" title={etiqueta} onClick={() => void a(pista)}>
      {texto}
    </button>
  );
}

/** The cover as large as the window allows, which takes on its color entirely. */
export function PantallaReproduciendo() {
  const { pista } = estado.value;
  const { panel } = config.value.reproduciendo;
  const ano = pista?.fecha?.slice(0, 4);

  return (
    <main class="pantalla tarjeta">
      <Encabezado compacto>
        <BotonIcono icono="bajar" etiqueta={t('comun.cerrar')} onClick={volver} />
        <span class="relleno" />
        <nav class="pestanas" aria-label={t('nav.reproduciendo')}>
          {PANELES.map(({ id, icono }) => (
            <button
              key={id}
              type="button"
              class="pestana"
              aria-pressed={panel === id}
              onClick={() => alternarPanel(id)}
            >
              <Icono nombre={icono} lado={16} />
              <span>{t(`${id}.titulo`)}</span>
            </button>
          ))}
        </nav>
      </Encabezado>
      <div class={`reproduciendo ${panel === 'nada' ? 'sin-panel' : ''}`}>
        <section class="reproduciendo-pista">
          <Caratula pista={pista} lado={600} clase="reproduciendo-caratula" />
          <div class="reproduciendo-texto">
            <h1>{pista?.titulo ?? t('rep.nada')}</h1>
            {pista?.artista && (
              <p>
                <Ir a={irAlArtista} pista={pista} texto={pista.artista} etiqueta={t('local.irArtista')} />
              </p>
            )}
            {pista?.album && (
              <p class="nota">
                <Ir a={irAlAlbum} pista={pista} texto={pista.album} etiqueta={t('local.irAlbum')} />
                {ano && ` (${ano})`}
              </p>
            )}
            {pista?.calidad && <p class="nota calidad">{textoCalidad(pista.calidad)}</p>}
          </div>
        </section>
        {panel !== 'nada' && (
          <section class="reproduciendo-panel" aria-label={t(`${panel}.titulo`)}>
            {panel === 'letras' ? <Letras /> : <Cola />}
          </section>
        )}
      </div>
    </main>
  );
}
