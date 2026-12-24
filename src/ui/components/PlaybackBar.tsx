import { useSignal } from '@preact/signals';
import { formatearTiempo, tiempoHablado } from '@shared/time';
import { estado, ordenar, posicion, t } from '../state/store';
import { BotonIcono, Deslizador } from './basics';

/** The progress line is the top edge of the bar, from side to side. */
export function Progreso() {
  const arrastre = useSignal<number | null>(null);
  const { pista, capacidades } = estado.value;
  const total = pista?.duracionMs ?? 0;
  const actual = arrastre.value ?? posicion.value;
  return (
    <Deslizador
      clase="progreso"
      valor={Math.min(actual, total)}
      max={total || 1}
      paso={1000}
      etiqueta={t('rep.posicion')}
      texto={t('rep.posicionDe', { actual: tiempoHablado(actual), total: tiempoHablado(total) })}
      deshabilitado={!capacidades.posicionar || total === 0}
      onMover={(ms) => (arrastre.value = ms)}
      onSoltar={(ms) => {
        arrastre.value = null;
        ordenar({ tipo: 'posicionar', ms });
      }}
    />
  );
}

export function Tiempos() {
  const total = estado.value.pista?.duracionMs ?? 0;
  if (!estado.value.pista) return null;
  return (
    <span class="tiempos" aria-hidden="true">
      {formatearTiempo(posicion.value)}
      {total > 0 && ` / ${formatearTiempo(total)}`}
    </span>
  );
}

/** The time on each side of the line: elapsed and total. */
export function ProgresoConTiempos() {
  const { pista } = estado.value;
  const total = pista?.duracionMs ?? 0;
  return (
    <div class="barra-tiempo">
      <span aria-hidden="true">{pista && formatearTiempo(posicion.value)}</span>
      <Progreso />
      <span aria-hidden="true">{total > 0 && formatearTiempo(total)}</span>
    </div>
  );
}

export function BotonReproducir({ lado = 24 }: { lado?: number }) {
  const { estado: actual, capacidades, preparando } = estado.value;
  const suena = actual === 'reproduciendo' || actual === 'cargando';
  return (
    <BotonIcono
      clase={`boton-reproducir ${preparando || actual === 'cargando' ? 'ocupado' : ''}`}
      icono={suena ? 'pausar' : 'reproducir'}
      etiqueta={t(suena ? 'rep.pausar' : 'rep.reproducir')}
      lado={lado}
      deshabilitado={!capacidades.reproducir}
      onClick={() => ordenar({ tipo: 'alternar' })}
    />
  );
}

export function Transporte({ compacto = false }: { compacto?: boolean }) {
  const { aleatorio, repetir, capacidades } = estado.value;
  return (
    <div class="transporte" role="group" aria-label={t('rep.barra')}>
      {!compacto && (
        <BotonIcono
          clase="secundario"
          icono="aleatorio"
          etiqueta={t('rep.aleatorio')}
          activo={aleatorio}
          lado={18}
          deshabilitado={!capacidades.aleatorio}
          onClick={() => ordenar({ tipo: 'aleatorio' })}
        />
      )}
      <BotonIcono
        icono="anterior"
        etiqueta={t('rep.anterior')}
        deshabilitado={!capacidades.anterior}
        onClick={() => ordenar({ tipo: 'anterior' })}
      />
      <BotonReproducir />
      <BotonIcono
        icono="siguiente"
        etiqueta={t('rep.siguiente')}
        deshabilitado={!capacidades.siguiente}
        onClick={() => ordenar({ tipo: 'siguiente' })}
      />
      {!compacto && (
        <BotonIcono
          clase="secundario"
          icono={repetir === 'una' ? 'repetirUna' : 'repetir'}
          etiqueta={t(`rep.repetir.${repetir}`)}
          activo={repetir !== 'no'}
          lado={18}
          deshabilitado={!capacidades.repetir}
          onClick={() => ordenar({ tipo: 'repetir' })}
        />
      )}
    </div>
  );
}

export function BotonFavorita() {
  const { pista, favorita } = estado.value;
  if (!pista) return null;
  return (
    <BotonIcono
      icono={favorita ? 'favoritaPuesta' : 'favorita'}
      etiqueta={t(favorita ? 'rep.quitarFavorita' : 'rep.favorita')}
      activo={favorita ?? false}
      // While Apple answers, or with a file that is not in the library.
      deshabilitado={favorita === null}
      onClick={() => ordenar({ tipo: 'favorita' })}
    />
  );
}

export function Volumen() {
  const { volumen, silenciado } = estado.value;
  const efectivo = silenciado ? 0 : volumen;
  return (
    <div
      class="volumen"
      onWheel={(e) => {
        e.preventDefault();
        ordenar({ tipo: 'volumen-relativo', delta: e.deltaY < 0 ? 0.05 : -0.05 });
      }}
    >
      <BotonIcono
        icono={efectivo === 0 ? 'silencio' : efectivo < 0.5 ? 'volumenBajo' : 'volumen'}
        etiqueta={t(silenciado ? 'rep.activarSonido' : 'rep.silenciar')}
        activo={silenciado}
        onClick={() => ordenar({ tipo: 'silenciar' })}
      />
      <Deslizador
        clase="deslizador-volumen"
        valor={Math.round(efectivo * 100)}
        max={100}
        etiqueta={t('rep.volumen')}
        texto={`${Math.round(efectivo * 100)} %`}
        onMover={(valor) => ordenar({ tipo: 'volumen', valor: valor / 100 })}
      />
    </div>
  );
}
