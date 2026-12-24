import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import type {
  AlbumLocal,
  Ambito,
  ArtistaLocal,
  GeneroLocal,
  ListaLocal,
  OrdenCanciones,
} from '@shared/library';
import { coincide } from '@shared/search';
import type { Clave } from '@shared/i18n/index';
import { formatearTiempo } from '@shared/time';
import type { Pista } from '@shared/types';
import { Boton, BotonIcono, Icono } from '../components/basics';
import { Encabezado } from '../components/Header';
import { direccionCaratula } from '../components/Cover';
import { preguntar } from '../components/TextDialog';
import type { NombreIcono } from '../components/icons';
import { CancionesDeAlbum, ListaCanciones, crearListaCon } from '../components/SongList';
import type { SeccionLocal, VistaLocal } from '../state/library';
import {
  abrirVista,
  biblioteca,
  encolar,
  filtro,
  listas,
  puedeVolver,
  reproducirLocal,
  vistaLocal,
  volverVista,
} from '../state/library';
import { nombreArtista, textoCalidad } from '../state/texts';
import { mostrarAviso, t } from '../state/store';
import { abrirMenu } from '../components/Menu';

const SECCIONES: { id: SeccionLocal; icono: NombreIcono }[] = [
  { id: 'albumes', icono: 'disco' },
  { id: 'artistas', icono: 'artista' },
  { id: 'generos', icono: 'genero' },
  { id: 'canciones', icono: 'nota' },
  { id: 'recientes', icono: 'reciente' },
  { id: 'listas', icono: 'lista' },
];

export const contar = (n: number, que: 'canciones' | 'albumes'): string =>
  t(`local.${que}.${n === 1 ? 'uno' : 'otros'}` as Clave, { n });

/** Reads again when the library or what is requested changes. */
function useDatos<T>(leer: () => Promise<T>, dependencias: unknown[]): T | null {
  const datos = useSignal<T | null>(null);
  useEffect(() => {
    let vigente = true;
    void leer().then((d) => {
      if (vigente) datos.value = d;
    });
    return () => {
      vigente = false;
    };
  }, [biblioteca.value.version, ...dependencias]);
  return datos.value;
}

function BotonesReproducir({ ambito, n }: { ambito: Ambito; n: number }) {
  return (
    <div class="acciones">
      <Boton
        principal
        icono="reproducir"
        deshabilitado={n === 0}
        onClick={() => reproducirLocal({ que: ambito, modo: 'reproducir' })}
      >
        {t('local.reproducir')}
      </Boton>
      <Boton
        icono="aleatorio"
        deshabilitado={n === 0}
        onClick={() => reproducirLocal({ que: ambito, modo: 'reproducir', aleatorio: true })}
      >
        {t('local.barajar')}
      </Boton>
    </div>
  );
}

// ------------------------------------------------------------------ Grids

function Ficha(props: {
  titulo: string;
  subtitulo: string;
  caratulas: (string | undefined)[];
  redonda?: boolean;
  ambito: Ambito;
  pistas: number;
  onAbrir: () => void;
}) {
  const { titulo, subtitulo, caratulas, redonda, ambito, pistas, onAbrir } = props;
  const visibles = caratulas.filter((c) => c !== undefined);
  return (
    <div
      class={`ficha ${redonda ? 'redonda' : ''}`}
      onContextMenu={(e) =>
        abrirMenu(e, t('local.mas', { titulo }), [
          {
            texto: t('local.reproducir'),
            icono: 'reproducir',
            elegir: () => reproducirLocal({ que: ambito, modo: 'reproducir' }),
          },
          {
            texto: t('local.barajar'),
            icono: 'aleatorio',
            elegir: () => reproducirLocal({ que: ambito, modo: 'reproducir', aleatorio: true }),
          },
          {
            texto: t('local.ponerSiguiente'),
            icono: 'siguienteCola',
            elegir: () => encolar(ambito, 'siguiente', pistas),
          },
          { texto: t('local.ponerFinal'), icono: 'cola', elegir: () => encolar(ambito, 'final', pistas) },
        ])
      }
    >
      <button type="button" class="ficha-abrir" onClick={onAbrir}>
        <span class={`ficha-imagen ${visibles.length >= 4 ? 'mosaico' : ''}`}>
          {visibles.length === 0 ? (
            <Icono nombre={redonda ? 'artista' : 'nota'} lado={44} />
          ) : (
            visibles
              .slice(0, visibles.length >= 4 ? 4 : 1)
              .map((c) => (
                <img key={c} src={direccionCaratula(c, 170) ?? ''} alt="" loading="lazy" draggable={false} />
              ))
          )}
        </span>
        <span class="ficha-titulo">{titulo}</span>
        <span class="ficha-subtitulo">{subtitulo}</span>
      </button>
      {pistas > 0 && (
        <BotonIcono
          clase="ficha-reproducir"
          icono="reproducir"
          lado={18}
          etiqueta={`${t('local.reproducir')} ${titulo}`}
          onClick={() => reproducirLocal({ que: ambito, modo: 'reproducir' })}
        />
      )}
    </div>
  );
}

function RejillaAlbumes({ albumes, conArtista = true }: { albumes: AlbumLocal[]; conArtista?: boolean }) {
  return (
    <div class="rejilla">
      {albumes.map((a) => (
        <Ficha
          key={a.clave}
          titulo={a.titulo || t('local.albumDesconocido')}
          subtitulo={conArtista ? nombreArtista(a.artista) : String(a.ano ?? '')}
          caratulas={[a.caratula]}
          ambito={{ tipo: 'album', clave: a.clave }}
          pistas={a.pistas}
          onAbrir={() => abrirVista({ tipo: 'album', clave: a.clave })}
        />
      ))}
    </div>
  );
}

function SeccionAlbumes() {
  const albumes = useDatos(() => window.katxi.pedir('biblioteca:albumes', {}), []);
  return <div class="desplazable">{albumes && <RejillaAlbumes albumes={albumes} />}</div>;
}

function SeccionGrupos({ tipo }: { tipo: 'artista' | 'genero' }) {
  const grupos = useDatos<(ArtistaLocal | GeneroLocal)[]>(
    () => window.katxi.pedir(tipo === 'artista' ? 'biblioteca:artistas' : 'biblioteca:generos'),
    [tipo],
  );
  return (
    <div class="desplazable">
      <div class="rejilla">
        {grupos?.map((g) => (
          <Ficha
            key={g.nombre}
            titulo={tipo === 'artista' ? nombreArtista(g.nombre) : g.nombre}
            subtitulo={contar(g.albumes, 'albumes')}
            caratulas={[g.caratula]}
            redonda={tipo === 'artista'}
            ambito={{ tipo, nombre: g.nombre }}
            pistas={g.pistas}
            onAbrir={() => abrirVista({ tipo, nombre: g.nombre })}
          />
        ))}
      </div>
    </div>
  );
}

function SeccionCanciones({ ambito }: { ambito: Ambito }) {
  const orden = useSignal<OrdenCanciones>('artista');
  const canciones = useDatos(
    () => window.katxi.pedir('biblioteca:canciones', { ambito, orden: orden.value }),
    [ambito.tipo, orden.value],
  );
  return (
    <>
      <div class="barra-lista">
        <BotonesReproducir ambito={ambito} n={canciones?.length ?? 0} />
        <span class="relleno" />
        {ambito.tipo === 'todas' && (
          <label>
            {t('local.orden')}
            <select
              class="selector"
              value={orden.value}
              onChange={(e) => (orden.value = e.currentTarget.value as OrdenCanciones)}
            >
              {(['artista', 'titulo', 'album', 'anadida', 'duracion'] as const).map((o) => (
                <option key={o} value={o}>
                  {t(`local.orden.${o}`)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {canciones && <ListaCanciones pistas={canciones} />}
    </>
  );
}

const ImportarLista = () => (
  <Boton icono="importar" onClick={() => void window.katxi.pedir('listas:importar')}>
    {t('listas.importar')}
  </Boton>
);

function SeccionListas() {
  if (listas.value.length === 0) {
    return (
      <div class="vacio">
        <Icono nombre="lista" lado={40} />
        <h2>{t('listas.ninguna')}</h2>
        <div class="acciones">
          <Boton principal icono="mas" onClick={() => crearListaCon([])}>
            {t('listas.nueva')}
          </Boton>
          <ImportarLista />
        </div>
      </div>
    );
  }
  return (
    <div class="desplazable">
      <div class="barra-lista">
        <Boton icono="mas" onClick={() => crearListaCon([])}>
          {t('listas.nueva')}
        </Boton>
        <ImportarLista />
      </div>
      <div class="rejilla">
        {listas.value.map((lista) => (
          <Ficha
            key={lista.id}
            titulo={lista.nombre}
            subtitulo={contar(lista.pistas, 'canciones')}
            caratulas={lista.caratulas}
            ambito={{ tipo: 'lista', id: lista.id }}
            pistas={lista.pistas}
            onAbrir={() => abrirVista({ tipo: 'lista', id: lista.id })}
          />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Details

function Portada(props: { titulo: string; caratula?: string | undefined; children: ComponentChildren }) {
  return (
    <header class="portada">
      <div class="portada-caratula">
        {props.caratula ? (
          <img src={direccionCaratula(props.caratula, 220) ?? ''} alt="" />
        ) : (
          <Icono nombre="nota" lado={64} />
        )}
      </div>
      <div>
        <h1>{props.titulo}</h1>
        {props.children}
      </div>
    </header>
  );
}

const sumar = (pistas: readonly Pista[]): string =>
  `${contar(pistas.length, 'canciones')}, ${formatearTiempo(pistas.reduce((s, p) => s + p.duracionMs, 0))}`;

function DetalleAlbum({ clave }: { clave: string }) {
  const ambito: Ambito = { tipo: 'album', clave };
  const pistas = useDatos(() => window.katxi.pedir('biblioteca:canciones', { ambito }), [clave]);
  const [primera] = pistas ?? [];
  if (!pistas || !primera) return null;
  const artista = primera.artistaAlbum ?? primera.artista;
  return (
    <div class="desplazable detalle">
      <Portada titulo={primera.album || t('local.albumDesconocido')} caratula={primera.caratula}>
        <p>
          <button
            type="button"
            class="enlace"
            onClick={() => abrirVista({ tipo: 'artista', nombre: artista })}
          >
            {nombreArtista(artista)}
          </button>
        </p>
        <p class="nota">
          {[primera.fecha, sumar(pistas), textoCalidad(primera.calidad)].filter(Boolean).join('. ')}
        </p>
        <BotonesReproducir ambito={ambito} n={pistas.length} />
      </Portada>
      <CancionesDeAlbum pistas={pistas} />
    </div>
  );
}

function DetalleGrupo({ tipo, nombre }: { tipo: 'artista' | 'genero'; nombre: string }) {
  const ambito: Ambito = { tipo, nombre };
  const albumes = useDatos(
    () => window.katxi.pedir('biblioteca:albumes', { [tipo]: nombre }),
    [tipo, nombre],
  );
  const pistas = useDatos(() => window.katxi.pedir('biblioteca:canciones', { ambito }), [tipo, nombre]);
  return (
    <div class="desplazable detalle">
      <Portada
        titulo={tipo === 'artista' ? nombreArtista(nombre) : nombre}
        caratula={albumes?.find((a) => a.caratula)?.caratula}
      >
        <p class="nota">{pistas && sumar(pistas)}</p>
        <BotonesReproducir ambito={ambito} n={pistas?.length ?? 0} />
      </Portada>
      {albumes && <RejillaAlbumes albumes={albumes} conArtista={tipo === 'genero'} />}
    </div>
  );
}

function DetalleLista({ id }: { id: number }) {
  const lista: ListaLocal | undefined = listas.value.find((l) => l.id === id);
  const ambito: Ambito = { tipo: 'lista', id };
  const pistas = useDatos(() => window.katxi.pedir('biblioteca:canciones', { ambito }), [id]);
  if (!lista) return null;
  const renombrar = (): void =>
    preguntar({
      titulo: t('listas.renombrar'),
      campo: { etiqueta: t('listas.nombre'), valor: lista.nombre },
      aceptar: t('listas.guardar'),
      alAceptar: (nombre) => void window.katxi.pedir('listas:renombrar', { id, nombre }),
    });
  const borrar = (): void =>
    preguntar({
      titulo: t('listas.borrar'),
      nota: t('listas.borrarSeguro', { nombre: lista.nombre }),
      aceptar: t('listas.borrar'),
      alAceptar: () => {
        volverVista();
        void window.katxi.pedir('listas:borrar', id);
      },
    });
  return (
    <>
      <div class="barra-lista">
        <div class="lista-nombre">
          <h1>{lista.nombre}</h1>
          <p class="nota">{pistas && sumar(pistas)}</p>
        </div>
        <span class="relleno" />
        <BotonesReproducir ambito={ambito} n={pistas?.length ?? 0} />
        <BotonIcono icono="editar" lado={18} etiqueta={t('listas.renombrar')} onClick={renombrar} />
        <BotonIcono
          icono="exportar"
          lado={18}
          etiqueta={t('listas.exportar')}
          onClick={() => void window.katxi.pedir('listas:exportar', id)}
        />
        <BotonIcono icono="papelera" lado={18} etiqueta={t('listas.borrar')} onClick={borrar} />
      </div>
      {pistas?.length === 0 && <p class="panel-vacio">{t('listas.vacia')}</p>}
      {pistas && pistas.length > 0 && (
        <ListaCanciones
          pistas={pistas}
          onOrdenar={(nuevas) =>
            void window.katxi.pedir('listas:ordenar', { id, pistas: nuevas.map((p) => p.id) })
          }
        />
      )}
    </>
  );
}

function Filtrada({ texto }: { texto: string }) {
  const albumes = useDatos(() => window.katxi.pedir('biblioteca:albumes', {}), []);
  const canciones = useDatos(() => window.katxi.pedir('biblioteca:filtrar', texto), [texto]);
  const casan = albumes?.filter((a) => coincide(`${a.titulo} ${a.artista}`, texto)).slice(0, 12) ?? [];
  if (canciones?.length === 0 && casan.length === 0) {
    return <p class="panel-vacio">{t('local.nada', { texto })}</p>;
  }
  return (
    <>
      {casan.length > 0 && (
        <div class="fila-albumes">
          <RejillaAlbumes albumes={casan} />
        </div>
      )}
      {canciones && <ListaCanciones pistas={canciones} />}
    </>
  );
}

// ------------------------------------------------------------------ Screen

function SinMusica() {
  const { sugerida, carpetas, escaneo } = biblioteca.value;
  if (carpetas.length > 0 && escaneo) return <Escaneo />;
  return (
    <div class="vacio">
      <Icono nombre="carpetaMusica" lado={44} />
      <h2>{t(carpetas.length > 0 ? 'local.sinCanciones' : 'local.vacia.titulo')}</h2>
      <p>{carpetas.length > 0 ? carpetas.map((c) => c.ruta).join(', ') : t('local.vacia.texto')}</p>
      <div class="acciones">
        {sugerida && (
          <Boton
            principal
            icono="carpeta"
            onClick={() => void window.katxi.pedir('biblioteca:anadir-carpeta', 'sugerida')}
          >
            {t('local.usarSugerida', { carpeta: sugerida.replace(/^\/home\/[^/]+/, '~') })}
          </Boton>
        )}
        <Boton
          principal={!sugerida}
          icono="mas"
          onClick={() => void window.katxi.pedir('biblioteca:anadir-carpeta', 'otra')}
        >
          {t('local.elegirCarpeta')}
        </Boton>
      </div>
    </div>
  );
}

function Escaneo() {
  const { escaneo } = biblioteca.value;
  if (!escaneo) return null;
  return (
    <div class="escaneo" role="status">
      <progress max={escaneo.total || 1} value={escaneo.total ? escaneo.hechas : undefined} />
      {escaneo.total ? t('local.escaneando', escaneo) : t('local.buscandoArchivos')}
    </div>
  );
}

function Contenido({ vista }: { vista: VistaLocal }) {
  if (vista.tipo === 'album') return <DetalleAlbum clave={vista.clave} />;
  if (vista.tipo === 'lista') return <DetalleLista id={vista.id} />;
  if (vista.tipo !== 'seccion')
    return <DetalleGrupo key={vista.nombre} tipo={vista.tipo} nombre={vista.nombre} />;
  switch (vista.seccion) {
    case 'albumes':
      return <SeccionAlbumes />;
    case 'artistas':
      return <SeccionGrupos key="artista" tipo="artista" />;
    case 'generos':
      return <SeccionGrupos key="genero" tipo="genero" />;
    case 'canciones':
      return <SeccionCanciones key="todas" ambito={{ tipo: 'todas' }} />;
    case 'recientes':
      return <SeccionCanciones key="recientes" ambito={{ tipo: 'recientes' }} />;
    case 'listas':
      return <SeccionListas />;
    default:
      return vista.seccion satisfies never;
  }
}

export function PantallaLocal() {
  const { pistas, hayMpv, escaneo } = biblioteca.value;
  const vista = vistaLocal.value;
  const texto = filtro.value.trim();
  const vacia = pistas === 0;

  useEffect(() => {
    if (!hayMpv) mostrarAviso({ tipo: 'aviso', clave: 'local.sinMpv' });
  }, [hayMpv]);

  return (
    <main class="pantalla tarjeta">
      <Encabezado>
        {puedeVolver() && <BotonIcono icono="atras" etiqueta={t('local.volver')} onClick={volverVista} />}
        <h1>{t('nav.local')}</h1>
        {!vacia && (
          <input
            type="search"
            class="texto filtro"
            placeholder={t('local.filtrar')}
            aria-label={t('local.filtrar')}
            value={filtro.value}
            onInput={(e) => (filtro.value = e.currentTarget.value)}
          />
        )}
        <nav class="pestanas pestanas-debajo" aria-label={t('local.secciones')}>
          {SECCIONES.map(({ id, icono }) => (
            <button
              key={id}
              type="button"
              class="pestana"
              aria-current={!texto && vista.tipo === 'seccion' && vista.seccion === id ? 'page' : undefined}
              onClick={() => abrirVista({ tipo: 'seccion', seccion: id })}
            >
              <Icono nombre={icono} lado={16} />
              <span>{t(`local.${id}`)}</span>
            </button>
          ))}
        </nav>
      </Encabezado>
      <div class="local">
        {!vacia && escaneo && escaneo.total > 0 && <Escaneo />}
        {vacia ? <SinMusica /> : texto ? <Filtrada texto={texto} /> : <Contenido vista={vista} />}
      </div>
    </main>
  );
}
