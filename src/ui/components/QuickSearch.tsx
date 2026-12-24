import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { AccionAtajo } from '@shared/shortcuts';
import { ACCIONES_ATAJO, TEXTO_ATAJO, teclasDe } from '@shared/shortcuts';
import type { ModoAbrir, Resultado } from '@shared/search';
import { coincide } from '@shared/search';
import type { IdFuente } from '@shared/types';
import { ACCIONES } from '../state/actions';
import { abrirVista } from '../state/library';
import { apple, buscadorAbierto, config, instantanea, irA, mostrarAviso, t, idioma } from '../state/store';
import { listasApple } from '../state/apple-playlists';
import { superponer } from '../state/apple-view';
import { Icono } from './basics';
import { direccionCaratula } from './Cover';
import type { NombreIcono } from './icons';

const ESPERA_MS = 180;

interface Opcion {
  id: string;
  grupo: string;
  titulo: string;
  subtitulo?: string;
  icono: NombreIcono;
  caratula?: string | undefined;
  teclas?: string[];
  elegir: (modo: ModoAbrir) => void;
  /** When chosen, the search stays open. */
  sigue?: boolean;
}

const ICONO_TIPO: Record<Resultado['tipo'], NombreIcono> = {
  cancion: 'nota',
  album: 'disco',
  artista: 'artista',
  lista: 'lista',
};

function opcionesAcciones(texto: string): Opcion[] {
  const { atajos } = config.value;
  const deAtajo = ACCIONES_ATAJO.filter((accion) => accion !== 'buscador').map(
    (accion: AccionAtajo): Opcion => ({
      id: `accion-${accion}`,
      grupo: t('buscar.acciones'),
      titulo: t(TEXTO_ATAJO[accion]),
      icono: 'atajo',
      teclas: teclasDe(atajos[accion], idioma.value),
      elegir: () => ACCIONES[accion](),
    }),
  );
  const pantallas = [
    ['ajustes/sonido', 'ecu.titulo'],
    ['ajustes/sonido', 'sonido.salida'],
    ['ajustes/atajos', 'atajos.titulo'],
    ['ajustes/aspecto', 'ajustes.aspecto'],
  ] as const;
  const deAjustes = pantallas.map(([destino, clave]): Opcion => ({
    id: destino,
    grupo: t('buscar.acciones'),
    titulo: t(clave),
    subtitulo: t('ajustes.titulo'),
    icono: 'ajustes',
    elegir: () => irA(destino),
  }));
  const todas = [...deAtajo, ...deAjustes];
  return texto
    ? todas.filter((o) => coincide(`${o.titulo} ${o.subtitulo ?? ''}`, texto)).slice(0, 5)
    : deAtajo;
}

function deResultado(resultado: Resultado): Opcion {
  const { fuente, tipo, id, titulo, subtitulo, caratula } = resultado;
  return {
    id: `${fuente}-${tipo}-${id}`,
    grupo: t(`fuente.${fuente}`),
    titulo,
    subtitulo: [t(`buscar.tipo.${tipo}`), subtitulo].filter(Boolean).join(', '),
    icono: ICONO_TIPO[tipo],
    caratula,
    elegir: (modo) => {
      // In your music, an album, an artist or a playlist opens for viewing.
      if (fuente === 'local' && tipo !== 'cancion' && modo === 'reproducir') {
        if (tipo === 'album') abrirVista({ tipo, clave: id });
        else if (tipo === 'artista') abrirVista({ tipo, nombre: id });
        else abrirVista({ tipo, id: Number(id) });
        return;
      }
      void window.katxi.pedir('abrir', { resultado, modo });
      if (modo !== 'reproducir') mostrarAviso({ tipo: 'info', clave: 'buscar.anadida', datos: { titulo } });
      else if (tipo === 'artista' && fuente === 'apple') irA('apple');
    },
  };
}

/** Results of a source. Each goes its own way: local files do not wait for the internet. */
function useResultados(fuente: IdFuente, texto: string, lista = true): Resultado[] {
  const hallados = useSignal<Resultado[]>([]);
  const activa = lista && instantanea.fuentes.includes(fuente) && texto.length >= 2;
  useEffect(() => {
    hallados.value = [];
    if (!activa) return;
    let vigente = true;
    const reloj = setTimeout(() => {
      void window.katxi
        .pedir('buscar', { fuente, texto })
        .then((resultados) => {
          if (vigente) hallados.value = resultados;
        })
        .catch(() => {});
    }, ESPERA_MS);
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [texto, activa]);
  return hallados.value;
}

/** With local music, Apple's page does not load by itself: it uses memory and connects to the internet. */
const opcionCargarApple = (): Opcion => ({
  id: 'cargar-apple',
  grupo: t('fuente.apple'),
  titulo: t('buscar.enApple'),
  icono: 'buscar',
  sigue: true,
  elegir: () => void window.katxi.pedir('apple:cargar'),
});

function Dialogo() {
  const consulta = useSignal('');
  const elegida = useSignal(0);
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const texto = consulta.value.trim();
  const { gancho, cargada } = apple.value;
  // Yours, before the catalog's.
  const mias =
    texto.length >= 2 ? listasApple.value.filter((lista) => coincide(lista.titulo, texto)).slice(0, 4) : [];
  const resultados = [
    ...mias,
    ...useResultados('local', texto),
    ...useResultados('simulada', texto),
    ...useResultados('apple', texto, gancho === 'conectado').filter((r) => !mias.some((m) => m.id === r.id)),
  ];
  // The demo does not need Apple at all.
  const faltaApple = texto.length >= 2 && !cargada && !instantanea.fuentes.includes('simulada');
  const enlace = /^(https|itmss?|musics?):\/\/\S*music\.apple\.com\//i.test(texto);

  const opciones = useMemo(() => {
    if (enlace) {
      const abrir: Opcion = {
        id: 'enlace',
        grupo: t('nav.apple'),
        titulo: t('buscar.enlace'),
        subtitulo: texto,
        icono: 'enlace',
        elegir: () => void window.katxi.pedir('enlace:abrir', texto),
      };
      return [abrir];
    }
    return [
      ...resultados.map(deResultado),
      ...(faltaApple ? [opcionCargarApple()] : []),
      ...opcionesAcciones(texto),
    ];
  }, [texto, enlace, faltaApple, JSON.stringify(resultados.map((r) => r.id)), config.value.atajos]);

  const cerrar = (): void => {
    buscadorAbierto.value = false;
  };

  // Before painting, not after: whoever types quickly after the shortcut would lose the first letters.
  useLayoutEffect(() => {
    const soltar = superponer();
    const previo = document.activeElement as HTMLElement | null;
    entrada.current?.focus();
    return () => {
      soltar();
      previo?.focus();
    };
  }, []);
  useEffect(() => {
    elegida.value = 0;
  }, [texto]);

  const indice = Math.min(elegida.value, opciones.length - 1);
  useEffect(() => {
    lista.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [indice]);

  const ejecutar = (opcion: Opcion | undefined, modo: ModoAbrir): void => {
    if (!opcion) return;
    if (!opcion.sigue) cerrar();
    opcion.elegir(modo);
  };

  const alPulsar = (evento: KeyboardEvent): void => {
    const mover = { ArrowDown: 1, ArrowUp: -1 }[evento.key];
    if (mover && opciones.length > 0) elegida.value = (indice + mover + opciones.length) % opciones.length;
    else if (evento.key === 'Enter') ejecutar(opciones[indice], evento.ctrlKey ? 'siguiente' : 'reproducir');
    else if (evento.key === 'Escape') cerrar();
    else return;
    evento.preventDefault();
    evento.stopPropagation();
  };

  return (
    <div class="velo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div class="buscador" role="dialog" aria-modal="true" aria-label={t('buscar.titulo')}>
        <div class="buscador-entrada">
          <Icono nombre="buscar" />
          <input
            ref={entrada}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="buscador-lista"
            aria-activedescendant={opciones[indice] ? `opcion-${indice}` : undefined}
            aria-label={t('buscar.pista')}
            placeholder={t('buscar.pista')}
            spellcheck={false}
            value={consulta.value}
            onInput={(e) => (consulta.value = e.currentTarget.value)}
            onKeyDown={alPulsar}
          />
        </div>
        <ul id="buscador-lista" role="listbox" aria-label={t('buscar.titulo')} ref={lista}>
          {opciones.map((opcion, i) => {
            const caratula = direccionCaratula(opcion.caratula, 40);
            return [
              opcion.grupo !== opciones[i - 1]?.grupo && (
                <li key={`grupo-${opcion.grupo}`} role="presentation" class="buscador-grupo">
                  {opcion.grupo}
                </li>
              ),
              <li
                key={opcion.id}
                id={`opcion-${i}`}
                role="option"
                aria-selected={i === indice}
                onPointerMove={(e) => {
                  // A mouse resting on the list must not change what the keyboard chose.
                  if (e.movementX !== 0 || e.movementY !== 0) elegida.value = i;
                }}
                onClick={(e) => ejecutar(opcion, e.ctrlKey ? 'siguiente' : 'reproducir')}
              >
                <span class="buscador-imagen">
                  {caratula ? <img src={caratula} alt="" /> : <Icono nombre={opcion.icono} lado={18} />}
                </span>
                <span class="buscador-texto">
                  <span>{opcion.titulo}</span>
                  {opcion.subtitulo && <span>{opcion.subtitulo}</span>}
                </span>
                {opcion.teclas?.map((tecla) => (
                  <kbd key={tecla}>{tecla}</kbd>
                ))}
              </li>,
            ];
          })}
        </ul>
        {texto.length >= 2 && cargada && gancho === 'cargando' && (
          <p class="buscador-ayuda" role="status">
            {t('buscar.conectando')}
          </p>
        )}
        {opciones.length === 0 && <p class="panel-vacio">{t('buscar.nada', { texto })}</p>}
        <p class="buscador-ayuda">{t('buscar.ayuda')}</p>
      </div>
    </div>
  );
}

export const Buscador = () => (buscadorAbierto.value ? <Dialogo /> : null);
