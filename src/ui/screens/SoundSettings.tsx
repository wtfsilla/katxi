import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { formatearNumero } from '@shared/i18n/format';
import type { Config } from '@shared/config';
import { BANDAS, GANANCIA_MAXIMA, PLANO, PREAJUSTES, atenuacion, curva, leerAutoEq } from '@shared/equalizer';
import type { Preajuste } from '@shared/equalizer';
import type { Clave } from '@shared/i18n/index';
import type { EstadoSonido } from '@shared/types';
import { Boton, BotonIcono, FilaInterruptor, FilaSelector } from '../components/basics';
import { preguntar } from '../components/TextDialog';
import { PasoEnlace, Pasos } from '../components/Steps';
import { cambiarConfig, config, t } from '../state/store';

const ANCHO = 600;
const ALTO = 150;

const nombreBanda = (hz: number): string => (hz >= 1000 ? `${hz / 1000}k` : String(hz));
const conSigno = (db: number): string =>
  `${db > 0 ? '+' : ''}${formatearNumero(db, document.documentElement.lang)}`;

/** What the whole really does: neighboring bands add up and the controls do not show it. */
function Curva({ ganancias }: { ganancias: readonly number[] }) {
  const y = (db: number): number => ALTO / 2 - (db / (GANANCIA_MAXIMA * 1.25)) * (ALTO / 2);
  const puntos = curva(ganancias).map(
    ({ db }, i, todos) => `${(i / (todos.length - 1)) * ANCHO},${y(db).toFixed(1)}`,
  );
  return (
    <svg class="ecu-curva" viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" aria-hidden="true">
      {[-12, -6, 0, 6, 12].map((db) => (
        <line key={db} x1="0" x2={ANCHO} y1={y(db)} y2={y(db)} class={db === 0 ? 'cero' : ''} />
      ))}
      <polygon points={`0,${y(0)} ${puntos.join(' ')} ${ANCHO},${y(0)}`} />
      <polyline points={puntos.join(' ')} />
    </svg>
  );
}

function Ecualizador({ estado }: { estado: EstadoSonido }) {
  const { ecualizador } = config.value.audio;
  const { activo, ganancias, propios } = ecualizador;
  const cambiar = (cambio: Partial<Config['audio']['ecualizador']>): void =>
    cambiarConfig({ audio: { ecualizador: { ...ecualizador, ...cambio } } });

  const igual = (otras: readonly number[]): boolean => otras.every((g, i) => g === ganancias[i]);
  const deFabrica = (Object.keys(PREAJUSTES) as Preajuste[]).find((id) => igual(PREAJUSTES[id]));
  const propio = propios.findIndex((p) => igual(p.ganancias));
  const elegido = deFabrica ?? (propio >= 0 ? `propio-${propio}` : 'a-medida');
  const bajada = atenuacion(ganancias);

  const guardar = (): void =>
    preguntar({
      titulo: t('ecu.guardar'),
      campo: { etiqueta: t('ecu.nombre'), valor: '' },
      aceptar: t('listas.guardar'),
      alAceptar: (nombre) =>
        cambiar({
          propios: [
            ...propios.filter((p) => p.nombre !== nombre),
            { nombre: nombre.slice(0, 60), ganancias },
          ],
        }),
    });

  return (
    <section class="ecualizador" aria-label={t('ecu.titulo')}>
      <FilaInterruptor
        titulo={t('ecu.titulo')}
        nota={t(
          estado.ecualizador === 'activo' || estado.ecualizador === 'inactivo'
            ? 'ecu.nota'
            : `ecu.${estado.ecualizador}`,
        )}
        activo={activo}
        deshabilitado={estado.ecualizador === 'no-disponible'}
        onCambio={(si) => cambiar({ activo: si })}
      />
      <div class="ecu-barra">
        <select
          class="selector"
          aria-label={t('ecu.preajuste')}
          value={elegido}
          disabled={!activo}
          onChange={(e) => {
            const id = e.currentTarget.value;
            const nuevas = id.startsWith('propio-')
              ? propios[Number(id.slice(7))]?.ganancias
              : PREAJUSTES[id as Preajuste];
            if (nuevas) cambiar({ ganancias: [...nuevas] });
          }}
        >
          {elegido === 'a-medida' && <option value="a-medida">{t('ecu.aMedida')}</option>}
          {propios.length > 0 && (
            <optgroup label={t('ecu.propios')}>
              {propios.map((p, i) => (
                <option key={p.nombre} value={`propio-${i}`}>
                  {p.nombre}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={t('ecu.deFabrica')}>
            {(Object.keys(PREAJUSTES) as Preajuste[]).map((id) => (
              <option key={id} value={id}>
                {t(`ecu.pre.${id}` as Clave)}
              </option>
            ))}
          </optgroup>
        </select>
        {elegido === 'a-medida' && (
          <Boton deshabilitado={!activo} onClick={guardar}>
            {t('ecu.guardar')}
          </Boton>
        )}
        {propio >= 0 && !deFabrica && (
          <BotonIcono
            icono="papelera"
            lado={18}
            etiqueta={t('ecu.borrar', { nombre: propios[propio]?.nombre ?? '' })}
            onClick={() => cambiar({ propios: propios.filter((_, i) => i !== propio) })}
          />
        )}
        <span class="relleno" />
        <Boton deshabilitado={!activo || igual(PLANO)} onClick={() => cambiar({ ganancias: [...PLANO] })}>
          {t('ecu.aplanar')}
        </Boton>
      </div>
      <div class={`ecu-panel ${activo ? '' : 'apagado'}`}>
        <Curva ganancias={ganancias} />
        <div class="ecu-bandas">
          {BANDAS.map((hz, i) => {
            const valor = ganancias[i] ?? 0;
            return (
              <label key={hz} class="ecu-banda">
                <output>{conSigno(valor)}</output>
                <input
                  type="range"
                  min={-GANANCIA_MAXIMA}
                  max={GANANCIA_MAXIMA}
                  step={0.5}
                  value={valor}
                  disabled={!activo}
                  aria-label={t('ecu.banda', { hz: nombreBanda(hz) })}
                  aria-valuetext={`${conSigno(valor)} dB`}
                  onInput={(e) => {
                    const nuevo = e.currentTarget.valueAsNumber;
                    cambiar({ ganancias: ganancias.map((g, j) => (j === i ? nuevo : g)) });
                  }}
                  onDblClick={() => cambiar({ ganancias: ganancias.map((g, j) => (j === i ? 0 : g)) })}
                />
                <span>{nombreBanda(hz)}</span>
              </label>
            );
          })}
        </div>
      </div>
      <p class="nota">
        {bajada < 0 ? t('ecu.atenuacion', { db: conSigno(-bajada).slice(1) }) : t('ecu.sinAtenuacion')}
      </p>
    </section>
  );
}

/** Corrections measured for thousands of headphones, from the AutoEq project. */
function Auriculares() {
  const nombre = useSignal('');
  const texto = useSignal('');
  const ganancias = leerAutoEq(texto.value);
  const falla = texto.value.trim() !== '' && ganancias === null;
  const anadir = (): void => {
    if (!ganancias) return;
    const { ecualizador } = config.value.audio;
    const nuevo = { nombre: nombre.value.trim().slice(0, 60) || t('ecu.auriculares'), ganancias };
    const propios = [...ecualizador.propios.filter((p) => p.nombre !== nuevo.nombre), nuevo];
    cambiarConfig({ audio: { ecualizador: { activo: true, ganancias, propios } } });
    nombre.value = '';
    texto.value = '';
  };
  return (
    <details class="auriculares">
      <summary>{t('ecu.auto')}</summary>
      <p class="nota">{t('ecu.auto.nota')}</p>
      <Pasos>
        <PasoEnlace texto={t('ecu.auto.paso1')} pagina="autoeq" />
        <li>{t('ecu.auto.paso2')}</li>
        <li>{t('ecu.auto.paso3')}</li>
      </Pasos>
      <label class="campo">
        <span>{t('ecu.auto.nombre')}</span>
        <input
          type="text"
          class="texto"
          maxLength={60}
          value={nombre.value}
          onInput={(e) => (nombre.value = e.currentTarget.value)}
        />
      </label>
      <label class="campo">
        <span>{t('ecu.auto.texto')}</span>
        <textarea
          class="texto"
          rows={5}
          spellcheck={false}
          value={texto.value}
          onInput={(e) => (texto.value = e.currentTarget.value)}
        />
      </label>
      {falla && (
        <p class="fallo" role="status">
          {t('ecu.auto.falla')}
        </p>
      )}
      <div class="acciones">
        <Boton principal deshabilitado={!ganancias} onClick={anadir}>
          {t('ecu.auto.anadir')}
        </Boton>
      </div>
    </details>
  );
}

export function AjustesSonido() {
  const estado = useSignal<EstadoSonido | null>(null);
  useEffect(() => {
    void window.katxi.pedir('sonido:leer').then((dato) => (estado.value = dato));
    return window.katxi.alRecibir('sonido', (dato) => (estado.value = dato));
  }, []);
  const { audio } = config.value;
  const dato = estado.value;
  if (!dato) return null;
  const falta = audio.salida !== '' && !dato.salidas.some((s) => s.nombre === audio.salida);
  const delSistema = dato.salidas.find((s) => s.sistema)?.descripcion;
  return (
    <>
      <FilaSelector
        titulo={t('sonido.salida')}
        nota={t(!dato.disponible ? 'sonido.sinPactl' : falta ? 'sonido.falta' : 'sonido.salida.nota')}
        valor={audio.salida}
        opciones={[
          ['', delSistema ? t('sonido.delSistema.nombre', { nombre: delSistema }) : t('sonido.delSistema')],
          ...dato.salidas.map((s) => [s.nombre, s.descripcion] as const),
          ...(falta ? [[audio.salida, t('sonido.desconectada')] as const] : []),
        ]}
        onCambio={(salida) => cambiarConfig({ audio: { salida } })}
      />
      <Ecualizador estado={dato} />
      {dato.ecualizador !== 'no-disponible' && <Auriculares />}
    </>
  );
}
