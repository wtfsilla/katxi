import { useEffect, useMemo, useRef } from 'preact/hooks';
import { formatearNumero } from '@shared/i18n/format';
import type { Letra, Palabra } from '@shared/lyrics';
import { posicionEn } from '@shared/types';
import {
  ajustarDesfase,
  buscandoLetra,
  buscarOtraVez,
  letra,
  lineaActual,
  seguirLetra,
} from '../state/lyrics';
import { config, estado, ordenar, t, idioma } from '../state/store';
import { Boton, BotonIcono } from './basics';

/** After scrolling by hand, how long that is respected before following the song again. */
const PAUSA_SEGUIR_MS = 4000;

const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * The current line, word by word. Each one carries an animation that waits for its moment: no clock is
 * needed, and with the window hidden nobody works.
 */
function VersoCantado({ palabras, desfaseMs }: { palabras: Palabra[]; desfaseMs: number }) {
  const actual = estado.value;
  // A pause or a jump changes the mark. It starts from scratch with the new delays.
  const vez = `${actual.marca}-${actual.estado}-${desfaseMs}`;
  const esperas = useMemo(() => {
    const ahora = posicionEn(actual) - desfaseMs;
    return palabras.map(({ ms }) => ms - ahora);
  }, [vez, palabras]);
  return (
    <span key={vez} class={actual.estado === 'reproduciendo' ? 'cantado' : 'cantado en-pausa'}>
      {palabras.map(({ texto }, i) => (
        <span key={i} style={{ animationDelay: `${esperas[i] ?? 0}ms` }}>
          {texto}
        </span>
      ))}
    </span>
  );
}

function Sincronizada({ dato }: { dato: Letra }) {
  const caja = useRef<HTMLOListElement>(null);
  const tocada = useRef(0);
  const actual = lineaActual.value;

  useEffect(() => {
    const lista = caja.current;
    const linea = lista?.children[Math.max(0, actual)] as HTMLElement | undefined;
    if (!lista || !linea || Date.now() - tocada.current < PAUSA_SEGUIR_MS) return;
    lista.scrollTo({
      top: linea.offsetTop - lista.clientHeight * 0.38 + linea.offsetHeight / 2,
      behavior: sinMovimiento.matches ? 'instant' : 'smooth',
    });
  }, [actual, dato]);

  const marcar = (): void => {
    tocada.current = Date.now();
  };
  return (
    <ol class="letra letra-sincronizada" ref={caja} onWheel={marcar} onPointerDown={marcar}>
      {dato.lineas.map((linea, i) => (
        <li key={i} class={i === actual ? 'actual' : i < actual ? 'pasada' : ''}>
          {linea.texto ? (
            <button
              type="button"
              title={t('letras.irA')}
              aria-current={i === actual ? 'true' : undefined}
              onClick={() => {
                tocada.current = 0;
                ordenar({ tipo: 'posicionar', ms: Math.max(0, linea.ms + dato.desfaseMs) });
              }}
            >
              {i === actual && linea.palabras ? (
                <VersoCantado palabras={linea.palabras} desfaseMs={dato.desfaseMs} />
              ) : (
                linea.texto
              )}
            </button>
          ) : (
            <span aria-hidden="true">♪</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function Pie({ dato }: { dato: Letra }) {
  const segundos = dato.desfaseMs / 1000;
  return (
    <footer class="letra-pie">
      <span>{dato.origen && t(`letras.origen.${dato.origen}`)}</span>
      {dato.lineas.length > 0 && (
        <div role="group" aria-label={t('letras.desfase')}>
          <BotonIcono
            icono="menos"
            lado={16}
            etiqueta={t('letras.antes')}
            onClick={() => ajustarDesfase(-500)}
          />
          <button
            type="button"
            class="letra-desfase"
            title={t('letras.restablecer')}
            disabled={segundos === 0}
            onClick={() => ajustarDesfase(null)}
          >
            {t('letras.desfase.valor', {
              segundos: formatearNumero(segundos, idioma.value, { signDisplay: 'exceptZero' }),
            })}
          </button>
          <BotonIcono
            icono="mas"
            lado={16}
            etiqueta={t('letras.despues')}
            onClick={() => ajustarDesfase(500)}
          />
        </div>
      )}
    </footer>
  );
}

export function Letras() {
  useEffect(seguirLetra, []);
  const dato = letra.value;
  const { tamanoLetra, alineacionLetra } = config.value.reproduciendo;

  if (!estado.value.pista) return <p class="panel-vacio">{t('rep.nada')}</p>;
  if (buscandoLetra.value) return <p class="panel-vacio">{t('letras.buscando')}</p>;
  if (!dato || dato.estado !== 'hay') {
    const clave = {
      'no-hay': 'letras.noHay',
      instrumental: 'letras.instrumental',
      error: 'letras.error',
      desactivada: 'letras.desactivada',
      hay: 'letras.noHay',
    } as const;
    const resultado = dato?.estado ?? 'no-hay';
    return (
      <div class="panel-vacio">
        <p>{t(clave[resultado])}</p>
        {(resultado === 'no-hay' || resultado === 'error') && (
          <Boton icono="recargar" onClick={buscarOtraVez}>
            {t('letras.otraVez')}
          </Boton>
        )}
      </div>
    );
  }
  return (
    <div class={`letras letras-${tamanoLetra} letras-${alineacionLetra}`}>
      {dato.lineas.length > 0 ? (
        <Sincronizada dato={dato} />
      ) : (
        <div class="letra">
          <p class="nota">{t('letras.sinTiempos')}</p>
          <p class="letra-plana">{dato.texto}</p>
        </div>
      )}
      <Pie dato={dato} />
    </div>
  );
}
