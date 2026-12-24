import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { ATAJOS_GLOBALES } from '@shared/shortcuts';
import type { Config } from '@shared/config';
import { ACENTOS, PAGINAS_INICIO, TEMAS, TEMAS_SIN_ACENTO } from '@shared/options';
import type { EstadoIntegracion } from '@shared/types';
import type { Clave } from '@shared/i18n/index';
import {
  apple as estadoApple,
  aspecto,
  cambiarConfig,
  config,
  instantanea,
  seccionAjustes,
  t,
} from '../state/store';
import { Boton, Fila, FilaInterruptor, FilaSelector, Icono } from '../components/basics';
import { Encabezado } from '../components/Header';
import type { NombreIcono } from '../components/icons';
import { AjustesAtajos } from './ShortcutSettings';
import { AjustesBiblioteca } from './LibrarySettings';
import { AjustesServicios } from './ServiceSettings';
import { AjustesSonido } from './SoundSettings';

const SECCIONES: { id: typeof seccionAjustes.value; icono: NombreIcono; texto: Clave }[] = [
  { id: 'aspecto', icono: 'paleta', texto: 'ajustes.aspecto' },
  { id: 'ventana', icono: 'ventana', texto: 'ajustes.ventana' },
  { id: 'sonido', icono: 'ecualizador', texto: 'ajustes.sonido' },
  { id: 'biblioteca', icono: 'carpetaMusica', texto: 'ajustes.biblioteca' },
  { id: 'reproduccion', icono: 'reproduciendo', texto: 'ajustes.reproduccion' },
  { id: 'servicios', icono: 'servicios', texto: 'ajustes.servicios' },
  { id: 'atajos', icono: 'atajo', texto: 'ajustes.atajos' },
  { id: 'sistema', icono: 'escritorio', texto: 'ajustes.sistema' },
  { id: 'apple', icono: 'nota', texto: 'ajustes.appleMusic' },
];

const opciones = <const T extends string>(valores: readonly T[], prefijo: string): (readonly [T, string])[] =>
  valores.map((valor) => [valor, t(`${prefijo}.${valor}` as Clave)] as const);

/** Sample of each theme: it is chosen by how it looks, not by its name. */
function SelectorTema() {
  const { tema } = config.value.aspecto;
  return (
    <fieldset class="temas">
      <legend>{t('aspecto.tema')}</legend>
      {TEMAS.map((id) => (
        <label key={id} class="tema">
          <input
            type="radio"
            name="tema"
            value={id}
            checked={tema === id}
            onChange={() =>
              // Breeze and Night go with the desktop's accent; the others bring their own.
              cambiarConfig({
                aspecto: { tema: id, origenAcento: TEMAS_SIN_ACENTO.includes(id) ? 'sistema' : 'tema' },
              })
            }
          />
          <span
            class="tema-muestra"
            data-tema={id}
            data-modo={id !== 'noche' && !aspecto.value.oscuro ? 'claro' : 'oscuro'}
            aria-hidden="true"
          >
            <i />
            <i />
            <i />
          </span>
          <span>{t(`aspecto.tema.${id}`)}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** A few colors at hand, and any other with the picker. */
function SelectorAcento() {
  const { acento } = config.value.aspecto;
  const cambiar = (valor: string): void => cambiarConfig({ aspecto: { acento: valor } });
  return (
    <Fila titulo={t('aspecto.acento')}>
      {({ id }) => (
        <div class="acentos">
          {ACENTOS.map((color) => (
            <button
              key={color}
              type="button"
              class="acento"
              ref={(e) => e?.style.setProperty('--color', color)}
              aria-label={color}
              aria-pressed={acento === color}
              onClick={() => cambiar(color)}
            />
          ))}
          <input
            type="color"
            id={id}
            class="color"
            value={acento}
            onChange={(e) => cambiar(e.currentTarget.value)}
          />
        </div>
      )}
    </Fila>
  );
}

function Aspecto() {
  const { aspecto: actual, idioma, reproduciendo } = config.value;
  const cambiar = (cambio: Partial<Config['aspecto']>): void => cambiarConfig({ aspecto: cambio });
  return (
    <>
      <SelectorTema />
      <FilaSelector
        titulo={t('aspecto.modo')}
        {...(actual.tema === 'noche' ? { nota: t('aspecto.tema.noche.nota') } : {})}
        valor={actual.modo}
        opciones={opciones(['sistema', 'claro', 'oscuro'], 'aspecto.modo')}
        onCambio={(modo) => cambiar({ modo })}
      />
      <FilaSelector
        titulo={t('aspecto.origenAcento')}
        valor={actual.origenAcento}
        opciones={opciones(['sistema', 'tema', 'caratula', 'propio'], 'aspecto.origenAcento')}
        onCambio={(origenAcento) => cambiar({ origenAcento })}
      />
      {actual.origenAcento === 'propio' && <SelectorAcento />}
      <FilaSelector
        titulo={t('aspecto.tinte')}
        nota={t('aspecto.tinte.nota')}
        valor={actual.tinte}
        opciones={opciones(['sonando', 'siempre', 'nunca'], 'aspecto.tinte')}
        onCambio={(tinte) => cambiar({ tinte })}
      />

      <h3>{t('aspecto.distribucion')}</h3>
      <FilaInterruptor
        titulo={t('lateral.titulo')}
        nota={t('lateral.nota')}
        activo={!actual.lateralOculta}
        onCambio={(visible) => cambiar({ lateralOculta: !visible })}
      />
      <FilaSelector
        titulo={t('aspecto.lateral')}
        valor={actual.lateral}
        opciones={opciones(['estrecha', 'ancha'], 'aspecto.lateral')}
        onCambio={(lateral) => cambiar({ lateral })}
      />
      <FilaInterruptor
        titulo={t('lateral.listas')}
        nota={t('lateral.listas.nota')}
        activo={actual.lateralListas}
        onCambio={(lateralListas) => cambiar({ lateralListas })}
      />
      <FilaSelector
        titulo={t('aspecto.paneles')}
        valor={actual.paneles}
        opciones={opciones(['separados', 'unidos'], 'aspecto.paneles')}
        onCambio={(paneles) => cambiar({ paneles })}
      />
      <FilaSelector
        titulo={t('aspecto.esquinas')}
        valor={actual.esquinas}
        opciones={opciones(['rectas', 'suaves', 'redondas'], 'aspecto.esquinas')}
        onCambio={(esquinas) => cambiar({ esquinas })}
      />
      <FilaSelector
        titulo={t('aspecto.densidad')}
        valor={actual.densidad}
        opciones={opciones(['compacta', 'normal', 'amplia'], 'aspecto.densidad')}
        onCambio={(densidad) => cambiar({ densidad })}
      />
      <FilaSelector
        titulo={t('aspecto.progreso')}
        valor={actual.progreso}
        opciones={opciones(['centro', 'linea'], 'aspecto.progreso')}
        onCambio={(progreso) => cambiar({ progreso })}
      />
      <FilaInterruptor
        titulo={t('aspecto.animaciones')}
        activo={actual.animaciones}
        onCambio={(animaciones) => cambiar({ animaciones })}
      />

      <h3>{t('aspecto.textos')}</h3>
      <FilaSelector
        titulo={t('aspecto.escala')}
        valor={String(actual.escala)}
        opciones={[0.85, 1, 1.1, 1.25, 1.5].map((n) => [String(n), `${Math.round(n * 100)} %`] as const)}
        onCambio={(escala) => cambiar({ escala: Number(escala) })}
      />
      <Fila titulo={t('aspecto.fuente')} nota={t('aspecto.fuente.nota')}>
        {({ id, describe }) => (
          <input
            type="text"
            id={id}
            class="texto"
            aria-describedby={describe}
            placeholder={t('aspecto.fuente.sistema')}
            value={actual.fuente}
            maxLength={60}
            spellcheck={false}
            onChange={(e) => cambiar({ fuente: e.currentTarget.value.trim() })}
          />
        )}
      </Fila>
      <FilaSelector
        titulo={t('letras.tamano')}
        valor={reproduciendo.tamanoLetra}
        opciones={opciones(['pequena', 'mediana', 'grande'], 'letras.tamano')}
        onCambio={(tamanoLetra) => cambiarConfig({ reproduciendo: { tamanoLetra } })}
      />
      <FilaSelector
        titulo={t('letras.alineacion')}
        valor={reproduciendo.alineacionLetra}
        opciones={opciones(['izquierda', 'centro'], 'letras.alineacion')}
        onCambio={(alineacionLetra) => cambiarConfig({ reproduciendo: { alineacionLetra } })}
      />
      <FilaSelector
        titulo={t('aspecto.idioma')}
        valor={idioma}
        opciones={[
          ['sistema', t('aspecto.idioma.sistema')],
          ['es', 'Español'],
          ['gl', 'Galego'],
          ['en', 'English'],
        ]}
        onCambio={(valor) => cambiarConfig({ idioma: valor })}
      />

      <h3>{t('css.apartado')}</h3>
      <FilaInterruptor
        titulo={t('css.titulo')}
        nota={t('css.nota')}
        activo={actual.cssPropio}
        onCambio={(cssPropio) => cambiar({ cssPropio })}
      />
      {actual.cssPropio && (
        <div class="fila fila-boton">
          <Boton icono="editar" onClick={() => void window.katxi.pedir('css:abrir')}>
            {t('css.abrir')}
          </Boton>
        </div>
      )}
    </>
  );
}

function Reproduccion() {
  const { mini, letras, listas } = config.value;
  return (
    <>
      <FilaInterruptor
        titulo={t('listas.clicAleatorio')}
        nota={t('listas.clicAleatorio.nota')}
        activo={listas.clicAleatorio}
        onCambio={(clicAleatorio) => cambiarConfig({ listas: { clicAleatorio } })}
      />
      <FilaInterruptor
        titulo={t('letras.internet')}
        nota={t('letras.internet.nota')}
        activo={letras.buscarEnInternet}
        onCambio={(buscarEnInternet) => cambiarConfig({ letras: { buscarEnInternet } })}
      />
      <FilaSelector
        titulo={t('letras.preferida')}
        nota={t('letras.preferida.nota')}
        valor={letras.origen}
        opciones={opciones(['lrclib', 'apple'], 'letras.preferida')}
        onCambio={(origen) => cambiarConfig({ letras: { origen } })}
      />
      <FilaInterruptor
        titulo={t('mini.siempreVisible')}
        nota={t('mini.siempreVisible.nota')}
        activo={mini.siempreVisible}
        onCambio={(siempreVisible) => cambiarConfig({ mini: { siempreVisible } })}
      />
    </>
  );
}

function Ventana() {
  const { ventana } = config.value;
  const cambiar = (cambio: Partial<Config['ventana']>): void => cambiarConfig({ ventana: cambio });
  return (
    <>
      <FilaInterruptor
        titulo={t('ventana.cerrarABandeja')}
        nota={t('ventana.cerrarABandeja.nota')}
        activo={ventana.cerrarABandeja}
        onCambio={(cerrarABandeja) => cambiar({ cerrarABandeja })}
      />
      <FilaSelector
        titulo={t('ventana.barraTitulo')}
        nota={t('ajustes.reiniciar')}
        valor={ventana.barraTitulo}
        opciones={opciones(['integrada', 'sistema', 'ninguna'], 'ventana.barraTitulo')}
        onCambio={(barraTitulo) => cambiar({ barraTitulo })}
      />
      <FilaSelector
        titulo={t('ventana.plataforma')}
        nota={`${t('ventana.plataforma.nota')} ${t('ajustes.reiniciar')}`}
        valor={ventana.plataforma}
        opciones={opciones(['auto', 'wayland', 'x11'], 'ventana.plataforma')}
        onCambio={(plataforma) => cambiar({ plataforma })}
      />
    </>
  );
}

function Sistema() {
  const { sistema } = config.value;
  const integracion = useSignal<EstadoIntegracion | null>(null);
  useEffect(() => {
    void window.katxi.pedir('sistema:leer').then((dato) => (integracion.value = dato));
  }, []);
  const cambiar = (cambio: Partial<Config['sistema']>): void => cambiarConfig({ sistema: cambio });
  const estadoAtajos = integracion.value?.atajos ?? 'inactivos';
  return (
    <>
      <FilaInterruptor
        titulo={t('sis.notificaciones')}
        nota={t('sis.notificaciones.nota')}
        activo={sistema.notificaciones}
        onCambio={(notificaciones) => cambiar({ notificaciones })}
      />
      <FilaInterruptor
        titulo={t('sis.notificarConFoco')}
        activo={sistema.notificarConFoco}
        deshabilitado={!sistema.notificaciones}
        onCambio={(notificarConFoco) => cambiar({ notificarConFoco })}
      />
      <FilaInterruptor
        titulo={t('sis.atajos')}
        nota={`${t('sis.atajos.nota')} ${sistema.atajosGlobales ? t(`sis.atajos.${estadoAtajos}`) : ''}`}
        activo={sistema.atajosGlobales}
        onCambio={(activos) =>
          void window.katxi
            .pedir('sistema:atajos-globales', activos)
            .then((dato) => (integracion.value = dato))
        }
      />
      {sistema.atajosGlobales && ['portal', 'x11'].includes(estadoAtajos) && <TablaAtajosGlobales />}
      <FilaInterruptor
        titulo={t('sis.evitarSuspension')}
        nota={t('sis.evitarSuspension.nota')}
        activo={sistema.evitarSuspension}
        onCambio={(evitarSuspension) => cambiar({ evitarSuspension })}
      />
      <FilaInterruptor
        titulo={t('sis.autoarranque')}
        nota={t('sis.autoarranque.nota')}
        activo={integracion.value?.autoarranque ?? false}
        onCambio={(activo) =>
          void window.katxi.pedir('sistema:autoarranque', activo).then((dato) => (integracion.value = dato))
        }
      />
      <FilaSelector
        titulo={t('sis.iconoBandeja')}
        valor={sistema.iconoBandeja}
        opciones={opciones(['auto', 'claro', 'oscuro', 'color'], 'sis.iconoBandeja')}
        onCambio={(iconoBandeja) => cambiar({ iconoBandeja })}
      />
    </>
  );
}

function TablaAtajosGlobales() {
  return (
    <dl class="atajos">
      {ATAJOS_GLOBALES.map(({ id, texto, teclas }) => (
        <div key={id}>
          <dt>{t(texto)}</dt>
          <dd>
            {teclas.map((tecla) => (
              <kbd key={tecla}>{tecla}</kbd>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function AppleMusic() {
  const { apple } = config.value;
  const cambiar = (cambio: Partial<Config['apple']>): void => cambiarConfig({ apple: cambio });
  const textos: Record<(typeof PAGINAS_INICIO)[number], Clave> = {
    inicio: 'apple.inicio',
    novedades: 'apple.novedades',
    radio: 'apple.radio',
    biblioteca: 'apple.biblioteca',
    ultima: 'am.paginaInicio.ultima',
  };
  return (
    <>
      <FilaSelector
        titulo={t('am.paginaInicio')}
        valor={apple.paginaInicio}
        opciones={PAGINAS_INICIO.map((id) => [id, t(textos[id])] as const)}
        onCambio={(paginaInicio) => cambiar({ paginaInicio })}
      />
      <FilaInterruptor
        titulo={t('am.unClic')}
        nota={t('am.unClic.nota')}
        activo={apple.unClic}
        onCambio={(unClic) => cambiar({ unClic })}
      />
      {estadoApple.value.autoplay !== null && (
        <FilaInterruptor
          titulo={t('cola.autoplay')}
          nota={t('cola.autoplay.nota')}
          activo={estadoApple.value.autoplay}
          onCambio={(activo) => void window.katxi.pedir('apple:autoplay', activo)}
        />
      )}
      <FilaInterruptor
        titulo={t('am.ocultarBarra')}
        nota={t('am.ocultarBarra.nota')}
        activo={apple.ocultarBarraReproduccion}
        onCambio={(ocultarBarraReproduccion) => cambiar({ ocultarBarraReproduccion })}
      />
      <FilaInterruptor
        titulo={t('apl.soltar')}
        nota={t('apl.soltar.nota')}
        activo={apple.soltarEnPausa}
        onCambio={(soltarEnPausa) => cambiar({ soltarEnPausa })}
      />
      <FilaInterruptor
        titulo={t('am.integrarTema')}
        activo={apple.integrarTema}
        onCambio={(integrarTema) => cambiar({ integrarTema })}
      />
      <Fila titulo={t('am.tienda')} nota={t('am.tienda.nota')}>
        {({ id, describe }) => (
          <input
            type="text"
            id={id}
            class="texto texto-corto"
            aria-describedby={describe}
            value={apple.tienda}
            maxLength={2}
            pattern="[a-zA-Z]{2}|"
            onChange={(e) => {
              const tienda = e.currentTarget.value.toLowerCase();
              if (/^([a-z]{2})?$/.test(tienda)) cambiar({ tienda });
            }}
          />
        )}
      </Fila>
    </>
  );
}

export function PantallaAjustes() {
  const seccion = seccionAjustes.value;
  const actual = SECCIONES.find((s) => s.id === seccion) ?? SECCIONES[0];
  return (
    <main class="pantalla tarjeta">
      <Encabezado titulo={t('ajustes.titulo')} />
      <div class="ajustes">
        <nav class="ajustes-indice" aria-label={t('ajustes.secciones')}>
          {SECCIONES.map(({ id, icono, texto }) => (
            <button
              key={id}
              type="button"
              class="indice-destino"
              aria-current={id === seccion ? 'page' : undefined}
              onClick={() => (seccionAjustes.value = id)}
            >
              <Icono nombre={icono} lado={18} />
              <span>{t(texto)}</span>
            </button>
          ))}
        </nav>
        <section class="ajustes-contenido" key={seccion}>
          <h2>{actual && t(actual.texto)}</h2>
          {seccion === 'aspecto' && <Aspecto />}
          {seccion === 'ventana' && <Ventana />}
          {seccion === 'sonido' && <AjustesSonido />}
          {seccion === 'biblioteca' && <AjustesBiblioteca />}
          {seccion === 'reproduccion' && <Reproduccion />}
          {seccion === 'servicios' && <AjustesServicios />}
          {seccion === 'atajos' && <AjustesAtajos />}
          {seccion === 'sistema' && <Sistema />}
          {seccion === 'apple' && <AppleMusic />}
        </section>
        <p class="indice-pie">
          <span>{`katxi ${instantanea.version}`}</span>
          <button
            type="button"
            class="enlace-web"
            onClick={() => void window.katxi.pedir('extras:abrir-pagina', 'proyecto')}
          >
            {t('ajustes.proyecto')}
          </button>
        </p>
      </div>
    </main>
  );
}
