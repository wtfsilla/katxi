import { computed, useSignal } from '@preact/signals';
import type { Pista } from '@shared/types';
import { formatearTiempo } from '@shared/time';
import { anadirALista, encolar, listas, reproducirDesde } from '../state/library';
import { altoFila } from '../state/appearance';
import { irAlAlbum, irAlArtista } from '../state/navigate';
import { nombreArtista } from '../state/texts';
import { estado, t } from '../state/store';
import { BotonIcono, Icono } from './basics';
import { Caratula } from './Cover';
import { preguntar } from './TextDialog';
import { ListaVirtual } from './VirtualList';
import type { OpcionMenu } from './Menu';
import { abrirMenu } from './Menu';

/** Your playlists, to add those songs there. */
export const opcionesListas = (pistas: readonly Pista[]): OpcionMenu[] => [
  ...listas.value.slice(0, 50).map((lista) => ({
    texto: lista.nombre,
    icono: 'lista' as const,
    elegir: () => void anadirALista(lista, pistas),
  })),
  { texto: t('listas.nueva'), icono: 'mas', elegir: () => crearListaCon(pistas) },
];

export function opcionesPista(pista: Pista, quitar?: () => void): OpcionMenu[] {
  return [
    {
      texto: t('local.ponerSiguiente'),
      icono: 'siguienteCola',
      elegir: () => encolar([pista], 'siguiente', 1),
    },
    { texto: t('local.ponerFinal'), icono: 'cola', elegir: () => encolar([pista], 'final', 1) },
    ...(pista.album
      ? [{ texto: t('local.irAlbum'), icono: 'disco' as const, elegir: () => void irAlAlbum(pista) }]
      : []),
    ...(pista.artistaAlbum
      ? [
          {
            texto: t('local.irArtista'),
            icono: 'artista' as const,
            elegir: () => void irAlArtista(pista),
          },
        ]
      : []),
    ...(quitar ? [{ texto: t('listas.quitar'), icono: 'cerrar' as const, elegir: quitar }] : []),
    { texto: t('local.anadirALista'), titulo: true },
    ...opcionesListas([pista]),
  ];
}

export function crearListaCon(pistas: readonly Pista[]): void {
  preguntar({
    titulo: t('listas.nueva'),
    campo: { etiqueta: t('listas.nombre'), valor: '' },
    aceptar: t('listas.crear'),
    alAceptar: (nombre) =>
      void window.katxi.pedir('listas:crear', { nombre, pistas: pistas.map((p) => p.id) }),
  });
}

interface Props {
  pistas: readonly Pista[];
  /** In an album the cover and the album name are redundant: the number is shown. */
  enAlbum?: boolean;
  /** Allows reordering and removing (your own playlists). */
  onOrdenar?: (pistas: Pista[]) => void;
}

/** It only changes with the song: that way the rows are not repainted with every second that goes by. */
const sonando = computed(() => (estado.value.fuente === 'local' ? (estado.value.pista?.id ?? null) : null));

function Fila({ pista, pistas, i, enAlbum, onOrdenar }: Props & { pista: Pista; i: number }) {
  const suena = sonando.value === pista.id;
  const quitar = onOrdenar ? () => onOrdenar(pistas.filter((_, j) => j !== i)) : undefined;
  const menu = (e: MouseEvent): void =>
    abrirMenu(e, t('local.mas', { titulo: pista.titulo }), opcionesPista(pista, quitar));
  return (
    <div class={`cancion ${enAlbum ? 'en-album' : ''} ${suena ? 'suena' : ''}`} onContextMenu={menu}>
      <button
        type="button"
        class="cancion-boton"
        aria-current={suena ? 'true' : undefined}
        aria-label={t('cola.reproducir', { titulo: pista.titulo, artista: pista.artista })}
        onClick={() => reproducirDesde(pistas, pista)}
      >
        {enAlbum ? (
          <span class="cancion-numero">{suena ? <Icono nombre="volumen" lado={16} /> : pista.numero}</span>
        ) : (
          <Caratula pista={pista} lado={40} clase="cola-caratula" />
        )}
        <span class="cancion-titulo">
          <span>{pista.titulo}</span>
          <span>{nombreArtista(pista.artista)}</span>
        </span>
        {!enAlbum && <span class="cancion-album">{pista.album}</span>}
        <time>{formatearTiempo(pista.duracionMs)}</time>
      </button>
      <BotonIcono
        clase="cancion-menu"
        icono="puntos"
        lado={18}
        etiqueta={t('local.mas', { titulo: pista.titulo })}
        onClick={menu}
      />
    </div>
  );
}

/** Long list with its own scroll bar. It takes up the remaining height. */
export function ListaCanciones(props: Props) {
  const arrastrada = useSignal<number | null>(null);
  const { pistas, onOrdenar } = props;
  return (
    <ListaVirtual
      elementos={pistas}
      altoFila={altoFila.value}
      clave={(pista, i) => `${pista.id}-${i}`}
      clase="canciones"
      etiqueta={t('local.canciones')}
    >
      {(pista, i) => (
        <div
          class="cancion-soltar"
          draggable={onOrdenar !== undefined}
          onDragStart={() => (arrastrada.value = i)}
          onDragOver={(e) => arrastrada.value !== null && e.preventDefault()}
          onDragEnd={() => (arrastrada.value = null)}
          onDrop={() => {
            const desde = arrastrada.value;
            if (desde === null || desde === i || !onOrdenar) return;
            const nuevas = [...pistas];
            nuevas.splice(i, 0, ...nuevas.splice(desde, 1));
            onOrdenar(nuevas);
          }}
        >
          <Fila {...props} pista={pista} i={i} />
        </div>
      )}
    </ListaVirtual>
  );
}

/** The songs of an album, split by disc if it has several. */
export function CancionesDeAlbum({ pistas }: { pistas: readonly Pista[] }) {
  const discos = [...new Set(pistas.map((p) => p.disco ?? 1))];
  return (
    <div role="list" aria-label={t('local.canciones')}>
      {pistas.map((pista, i) => {
        const disco = pista.disco ?? 1;
        const nuevo = discos.length > 1 && disco !== (pistas[i - 1]?.disco ?? (i === 0 ? null : 1));
        return (
          <div key={pista.id} role="listitem" class="fila-album">
            {nuevo && <h2 class="disco">{t('local.disco', { n: disco })}</h2>}
            <Fila pistas={pistas} pista={pista} i={i} enAlbum />
          </div>
        );
      })}
    </div>
  );
}
