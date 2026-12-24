import { computed, useSignal } from '@preact/signals';
import { formatearTiempo } from '@shared/time';
import type { ElementoCola } from '@shared/types';
import { tienePagina } from '../state/navigate';
import { altoFila } from '../state/appearance';
import { apple, cola, estado, ordenar, t } from '../state/store';
import { BotonIcono, Icono } from './basics';
import { Caratula } from './Cover';
import { crearListaCon } from './SongList';
import { ListaVirtual } from './VirtualList';

// Outside the component: a queue of thousands is only walked when it changes, not with every second that goes
// by.
const total = computed(
  () =>
    cola.value.total ?? {
      canciones: cola.value.elementos.length,
      duracionMs: cola.value.elementos.reduce((suma, e) => suma + e.pista.duracionMs, 0),
    },
);
/** Songs opened on their own are not in the library and cannot go into a playlist. */
const guardables = computed(() =>
  cola.value.elementos.map((e) => e.pista).filter((pista) => pista.fuente === 'local' && tienePagina(pista)),
);
const editable = computed(() => estado.value.capacidades.editarCola);

export function Cola() {
  const { elementos, indice } = cola.value;
  const editarCola = editable.value;
  const arrastrada = useSignal<number | null>(null);
  const destino = useSignal<number | null>(null);

  if (elementos.length === 0) return <p class="panel-vacio">{t('cola.vacia')}</p>;

  const mover = (elemento: ElementoCola, a: number): void => {
    if (a >= 0 && a < elementos.length)
      ordenar({ tipo: 'mover-en-cola', idCola: elemento.idCola, destino: a });
  };

  const alPulsar = (evento: KeyboardEvent, elemento: ElementoCola, i: number): void => {
    if (!editarCola) return;
    if (evento.key === 'Delete') ordenar({ tipo: 'quitar-de-cola', idCola: elemento.idCola });
    else if (evento.altKey && evento.key === 'ArrowUp') mover(elemento, i - 1);
    else if (evento.altKey && evento.key === 'ArrowDown') mover(elemento, i + 1);
    else return;
    evento.preventDefault();
  };

  return (
    <>
      <div class="cola-resumen">
        <p>
          {t(total.value.canciones === 1 ? 'cola.resumen.uno' : 'cola.resumen.otros', {
            n: total.value.canciones,
            tiempo: formatearTiempo(total.value.duracionMs),
          })}
        </p>
        <div>
          {estado.value.fuente === 'apple' && apple.value.autoplay !== null && (
            <BotonIcono
              icono="infinito"
              lado={18}
              etiqueta={t('cola.autoplay')}
              activo={apple.value.autoplay}
              onClick={() => void window.katxi.pedir('apple:autoplay', !apple.value.autoplay)}
            />
          )}
          {guardables.value.length > 1 && (
            <BotonIcono
              icono="lista"
              lado={16}
              etiqueta={t('cola.guardar')}
              onClick={() => crearListaCon(guardables.value)}
            />
          )}
          {editarCola && indice < elementos.length - 1 && (
            <BotonIcono
              icono="papelera"
              lado={16}
              etiqueta={t('cola.vaciar')}
              onClick={() => ordenar({ tipo: 'vaciar-cola' })}
            />
          )}
        </div>
      </div>
      <ListaVirtual
        elementos={elementos}
        altoFila={altoFila.value}
        clave={(e) => e.idCola}
        enfocar={indice}
        clase="cola"
        etiqueta={t('cola.titulo')}
      >
        {(elemento, i) => {
          const { pista, idCola } = elemento;
          const suena = i === indice;
          return (
            <div
              class={[
                'cola-elemento',
                suena && 'suena',
                i < indice && 'pasada',
                destino.value === i &&
                  arrastrada.value !== null &&
                  (arrastrada.value > i ? 'antes' : 'despues'),
              ]
                .filter(Boolean)
                .join(' ')}
              draggable={editarCola}
              onDragStart={(e) => {
                arrastrada.value = i;
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (arrastrada.value === null) return;
                e.preventDefault();
                destino.value = i;
              }}
              onDrop={(e) => {
                e.preventDefault();
                const origen = arrastrada.value === null ? undefined : elementos[arrastrada.value];
                if (origen && arrastrada.value !== i) mover(origen, i);
              }}
              onDragEnd={() => {
                arrastrada.value = null;
                destino.value = null;
              }}
            >
              <button
                type="button"
                class="cola-cancion"
                aria-current={suena ? 'true' : undefined}
                aria-label={t('cola.reproducir', { titulo: pista.titulo, artista: pista.artista })}
                aria-keyshortcuts={editarCola ? 'Alt+ArrowUp Alt+ArrowDown Delete' : undefined}
                title={editarCola ? t('cola.ayuda') : undefined}
                onClick={() => ordenar({ tipo: 'ir-a', idCola })}
                onKeyDown={(e) => alPulsar(e, elemento, i)}
              >
                <Caratula pista={pista} lado={40} clase="cola-caratula" />
                <span class="cola-texto">
                  <span>{pista.titulo}</span>
                  <span>{pista.artista}</span>
                </span>
                {suena ? (
                  <Icono nombre="volumen" lado={16} />
                ) : (
                  <time>{pista.duracionMs > 0 ? formatearTiempo(pista.duracionMs) : ''}</time>
                )}
              </button>
              {editarCola && !suena && (
                <BotonIcono
                  clase="cola-quitar"
                  icono="cerrar"
                  lado={16}
                  etiqueta={t('cola.quitar', { titulo: pista.titulo })}
                  onClick={() => ordenar({ tipo: 'quitar-de-cola', idCola })}
                />
              )}
            </div>
          );
        }}
      </ListaVirtual>
    </>
  );
}
