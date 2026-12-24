import { useSignal } from '@preact/signals';
import { formatearFecha, formatearNumero } from '@shared/i18n/format';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import type { Estadisticas, Periodo, Puesto } from '@shared/statistics';
import { PERIODOS } from '@shared/statistics';
import type { Clave } from '@shared/i18n/index';
import { Boton, Icono } from '../components/basics';
import { Encabezado } from '../components/Header';
import { direccionCaratula } from '../components/Cover';
import { preguntar } from '../components/TextDialog';
import { config, irA, t } from '../state/store';

const HORA_MS = 3_600_000;

/** "3 h 12 min", "45 min" or "less than a minute". */
export function duracionLarga(ms: number): string {
  const minutos = Math.round(ms / 60_000);
  if (minutos < 1) return ms > 0 ? t('est.menosMinuto') : t('est.minutos', { m: 0 });
  const horas = Math.floor(minutos / 60);
  if (horas === 0) return t('est.minutos', { m: minutos });
  return horas >= 100 || minutos % 60 === 0
    ? t('est.horas', { h: horas })
    : t('est.horasMinutos', { h: horas, m: minutos % 60 });
}

const idioma = (): string => document.documentElement.lang;
const fecha = (clave: string, opciones: Intl.DateTimeFormatOptions): string =>
  formatearFecha(new Date(`${clave.length === 7 ? `${clave}-15` : clave}T12:00:00`), idioma(), opciones);

interface Barra {
  clave: string;
  /** Under the bar. Empty: not labeled, so that they do not pile up. */
  rotulo: string;
  nombre: string;
  ms: number;
}

/** Round mark above the maximum: 30 min, 1 h, 2 h, 5 h… */
export function techo(ms: number): number {
  const pasos = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 36, 48, 72, 100, 150, 200, 300, 500, 750];
  return (pasos.find((h) => h * HORA_MS >= ms) ?? Math.ceil(ms / HORA_MS / 100) * 100) * HORA_MS;
}

/** Bars of a single series: one color, axis from zero and the exact figure on hover. */
function Barras({ titulo, barras }: { titulo: string; barras: Barra[] }) {
  const senalada = useSignal<number | null>(null);
  const tope = techo(Math.max(...barras.map((b) => b.ms), 1));
  const actual = senalada.value === null ? undefined : barras[senalada.value];
  return (
    <figure class="grafica">
      <figcaption>
        <h2>{titulo}</h2>
        {/* The figure goes in a fixed place: it neither covers the neighboring bars nor jumps with the mouse. */}
        <output>{actual ? `${actual.nombre}: ${duracionLarga(actual.ms)}` : ''}</output>
      </figcaption>
      <div class="grafica-cuerpo" aria-hidden="true" onPointerLeave={() => (senalada.value = null)}>
        <div class="grafica-eje">
          <span>{duracionLarga(tope)}</span>
          <span>{duracionLarga(tope / 2)}</span>
          <span>0</span>
        </div>
        <div class="grafica-barras">
          {barras.map((barra, i) => (
            <div
              key={barra.clave}
              class={`grafica-columna ${senalada.value === i ? 'senalada' : ''}`}
              onPointerEnter={() => (senalada.value = i)}
            >
              <i style={{ height: `${(barra.ms / tope) * 100}%` }} />
              <span>{barra.rotulo}</span>
            </div>
          ))}
        </div>
      </div>
      <table class="solo-lectores">
        <caption>{titulo}</caption>
        <tbody>
          {barras.map((barra) => (
            <tr key={barra.clave}>
              <th scope="row">{barra.nombre}</th>
              <td>{duracionLarga(barra.ms)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function evolucion({ evolucion: tramos }: Estadisticas, periodo: Periodo): Barra[] {
  const porDias = periodo === 'semana' || periodo === 'mes';
  return tramos.map(({ clave, ms }, i) => ({
    clave,
    ms,
    nombre: fecha(
      clave,
      porDias ? { weekday: 'long', day: 'numeric', month: 'long' } : { month: 'long', year: 'numeric' },
    ),
    rotulo:
      periodo === 'semana'
        ? fecha(clave, { weekday: 'short' })
        : periodo === 'mes'
          ? (tramos.length - 1 - i) % 5 === 0
            ? fecha(clave, { day: 'numeric', month: 'short' })
            : ''
          : tramos.length <= 14 || clave.endsWith('-01')
            ? fecha(clave, tramos.length <= 14 ? { month: 'short' } : { year: 'numeric' })
            : '',
  }));
}

const horas = ({ porHora }: Estadisticas): Barra[] =>
  porHora.map((ms, h) => ({
    clave: String(h),
    ms,
    nombre: t('est.entre', { desde: h, hasta: (h + 1) % 24 }),
    rotulo: h % 6 === 0 ? `${h} h` : '',
  }));

function Lista({ titulo, puestos }: { titulo: string; puestos: Puesto[] }) {
  const mayor = puestos[0]?.veces ?? 1;
  return (
    <section class="puestos">
      <h2>{titulo}</h2>
      <ol>
        {puestos.map((p, i) => {
          const caratula = direccionCaratula(p.caratula, 40);
          return (
            <li key={`${p.nombre}-${p.detalle}`}>
              <span class="puesto-numero">{i + 1}</span>
              <span class="puesto-imagen">
                {caratula ? <img src={caratula} alt="" loading="lazy" /> : <Icono nombre="nota" lado={16} />}
              </span>
              <span class="puesto-texto">
                <span title={p.nombre}>{p.nombre}</span>
                {p.detalle && <span>{p.detalle}</span>}
                <i style={{ width: `${(p.veces / mayor) * 100}%` }} />
              </span>
              <span class="puesto-veces" title={duracionLarga(p.ms)}>
                {t(p.veces === 1 ? 'est.veces.uno' : 'est.veces.otros', { n: p.veces })}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Dato({ valor, children }: { valor: string; children: ComponentChildren }) {
  return (
    <div>
      <dt>{children}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

export function PantallaEstadisticas() {
  const periodo = useSignal<Periodo>('mes');
  const datos = useSignal<Estadisticas | null>(null);
  const leer = (): void =>
    void window.katxi.pedir('estadisticas:leer', periodo.value).then((d) => (datos.value = d));
  useEffect(leer, [periodo.value]);
  const d = datos.value;
  const n = (x: number): string => formatearNumero(x, idioma());

  return (
    <main class="pantalla tarjeta">
      <Encabezado titulo={t('nav.estadisticas')}>
        <nav class="pestanas" aria-label={t('est.periodo')}>
          {PERIODOS.map((p) => (
            <button
              key={p}
              type="button"
              class="pestana"
              aria-current={periodo.value === p ? 'true' : undefined}
              onClick={() => (periodo.value = p)}
            >
              {t(`est.periodo.${p}` as Clave)}
            </button>
          ))}
        </nav>
      </Encabezado>
      <div class="local">
        {d && d.canciones === 0 ? (
          <div class="vacio">
            <Icono nombre="estadisticas" lado={40} />
            <h2>{t('est.vacio')}</h2>
            <p>{t(config.value.extras.estadisticas ? 'est.vacio.texto' : 'est.apagadas')}</p>
            {!config.value.extras.estadisticas && (
              <Boton principal onClick={() => irA('ajustes/servicios')}>
                {t('nav.ajustes')}
              </Boton>
            )}
          </div>
        ) : (
          d && (
            <div class="desplazable estadisticas">
              <dl class="cifras">
                <Dato valor={duracionLarga(d.totalMs)}>{t('est.tiempo')}</Dato>
                <Dato valor={n(d.canciones)}>{t('est.canciones')}</Dato>
                <Dato valor={n(d.distintas)}>{t('est.distintas')}</Dato>
                <Dato valor={n(d.artistas)}>{t('est.artistas')}</Dato>
                <Dato valor={t(d.racha === 1 ? 'est.dias.uno' : 'est.dias.otros', { n: d.racha })}>
                  {t('est.racha')}
                </Dato>
              </dl>
              <div class="graficas">
                <Barras
                  titulo={t(['semana', 'mes'].includes(periodo.value) ? 'est.porDia' : 'est.porMes')}
                  barras={evolucion(d, periodo.value)}
                />
                <Barras titulo={t('est.porHora')} barras={horas(d)} />
              </div>
              <div class="listas-puestos">
                <Lista titulo={t('est.topCanciones')} puestos={d.topCanciones} />
                <Lista titulo={t('est.topArtistas')} puestos={d.topArtistas} />
                <Lista titulo={t('est.topAlbumes')} puestos={d.topAlbumes} />
              </div>
              <div class="acciones">
                <p class="nota">{t('est.privado')}</p>
                <Boton
                  icono="papelera"
                  onClick={() =>
                    preguntar({
                      titulo: t('est.borrar'),
                      nota: t('est.borrar.nota'),
                      aceptar: t('est.borrar'),
                      alAceptar: () => void window.katxi.pedir('estadisticas:borrar').then(leer),
                    })
                  }
                >
                  {t('est.borrar')}
                </Boton>
              </div>
            </div>
          )
        )}
      </div>
    </main>
  );
}
