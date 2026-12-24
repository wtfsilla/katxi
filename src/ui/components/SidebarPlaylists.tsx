import { useSignal } from '@preact/signals';
import { abrirVista, listas, reproducirLocal, vistaLocal } from '../state/library';
import { listasApple } from '../state/apple-playlists';
import { apple, ruta, t } from '../state/store';
import { Icono } from './basics';
import { direccionCaratula } from './Cover';

interface Entrada {
  id: string;
  nombre: string;
  caratula: string | undefined;
  abierta: boolean;
  abrir: () => void;
  poner: () => void;
}

interface PropsGrupo {
  titulo: string;
  entradas: Entrada[];
  /** The only one reached with the Tab key; between them, with the arrows. */
  conFoco: string | undefined;
  alEnfocar: (id: string) => void;
}

function Grupo({ titulo, entradas, conFoco, alEnfocar }: PropsGrupo) {
  if (entradas.length === 0) return null;
  return (
    <>
      <h2>{titulo}</h2>
      <ul aria-label={titulo}>
        {entradas.map(({ id, nombre, caratula, abierta, abrir, poner }) => {
          const imagen = direccionCaratula(caratula, 34);
          return (
            <li key={id} class="riel-lista">
              <button
                type="button"
                class="riel-lista-abrir"
                title={nombre}
                aria-label={t('lateral.verLista', { nombre })}
                aria-current={abierta ? 'page' : undefined}
                tabIndex={id === conFoco ? 0 : -1}
                onFocus={() => alEnfocar(id)}
                onClick={abrir}
              >
                <span class="riel-lista-imagen">
                  <Icono nombre="lista" lado={16} />
                  {imagen && (
                    <img
                      src={imagen}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => e.currentTarget.remove()}
                    />
                  )}
                </span>
                <span class="riel-lista-nombre">{nombre}</span>
              </button>
              <button
                type="button"
                class="riel-lista-poner"
                aria-label={t('lateral.ponerLista', { nombre })}
                title={t('local.reproducir')}
                tabIndex={-1}
                onClick={poner}
              >
                <Icono nombre="reproducir" lado={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Up and down go through the playlists; to the right is the button to play it. */
function moverFoco(evento: KeyboardEvent): void {
  if (evento.ctrlKey || evento.altKey || evento.shiftKey || evento.metaKey) return;
  const caja = evento.currentTarget as HTMLElement;
  const filas = [...caja.querySelectorAll('.riel-lista')];
  const actual = filas.findIndex((fila) => fila.contains(document.activeElement));
  const enFila = (i: number, clase = 'riel-lista-abrir'): HTMLElement | null | undefined =>
    filas[i]?.querySelector<HTMLElement>(`.${clase}`);
  const saltos: Record<string, () => HTMLElement | null | undefined> = {
    ArrowDown: () => enFila(actual + 1),
    ArrowUp: () => enFila(actual - 1),
    Home: () => enFila(0),
    End: () => enFila(filas.length - 1),
    ArrowRight: () => enFila(actual, 'riel-lista-poner'),
    ArrowLeft: () => enFila(actual),
  };
  const destino = saltos[evento.key]?.();
  if (!destino) return;
  evento.preventDefault();
  evento.stopPropagation();
  destino.focus();
}

/** Your playlists in the wide sidebar, to reach them with one click and play them with another. */
export function ListasLateral() {
  const vista = vistaLocal.value;
  const enfocada = useSignal<string | null>(null);
  const deApple = listasApple.value.map((lista): Entrada => ({
    id: lista.id,
    nombre: lista.titulo,
    caratula: lista.caratula,
    abierta: ruta.value === 'apple' && (apple.value.url?.endsWith(`/playlist/${lista.id}`) ?? false),
    abrir: () => void window.katxi.pedir('apple:ver', { lista: lista.id }),
    poner: () => void window.katxi.pedir('abrir', { resultado: lista, modo: 'reproducir' }),
  }));
  const propias = listas.value
    .filter((lista) => lista.pistas > 0)
    .map((lista): Entrada => ({
      id: String(lista.id),
      nombre: lista.nombre,
      caratula: lista.caratulas[0],
      abierta: ruta.value === 'local' && vista.tipo === 'lista' && vista.id === lista.id,
      abrir: () => abrirVista({ tipo: 'lista', id: lista.id }),
      poner: () => reproducirLocal({ que: { tipo: 'lista', id: lista.id }, modo: 'reproducir' }),
    }));
  if (deApple.length + propias.length === 0) return null;
  const todas = [...deApple, ...propias];
  const conFoco = (
    todas.find(({ id }) => id === enfocada.value) ??
    todas.find(({ abierta }) => abierta) ??
    todas[0]
  )?.id;
  const comunes = { conFoco, alEnfocar: (id: string) => (enfocada.value = id) };
  return (
    <div class="riel-listas" onKeyDown={moverFoco}>
      <Grupo titulo={t('fuente.apple')} entradas={deApple} {...comunes} />
      <Grupo titulo={t('fuente.local')} entradas={propias} {...comunes} />
    </div>
  );
}
