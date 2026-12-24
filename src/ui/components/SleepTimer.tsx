import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { PeticionTemporizador } from '@shared/types';
import { formatearTiempo } from '@shared/time';
import { superponer } from '../state/apple-view';
import { t, temporizador, ventanaVisible } from '../state/store';
import { Boton, BotonIcono } from './basics';

const MINUTOS = [15, 30, 45, 60, 90];

/** What is left, to the second. It only counts while visible. */
function Cuenta({ fin }: { fin: number }) {
  const ahora = useSignal(Date.now());
  useLayoutEffect(() => {
    if (!ventanaVisible.value) return;
    const reloj = setInterval(() => (ahora.value = Date.now()), 1000);
    return () => clearInterval(reloj);
  }, [ventanaVisible.value]);
  return <>{t('temp.queda', { tiempo: formatearTiempo(Math.max(0, fin - ahora.value)) })}</>;
}

function Menu({ cerrar }: { cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const estado = temporizador.value;
  const suspender = useSignal(estado.tipo !== 'apagado' && estado.suspender);

  useLayoutEffect(() => {
    const soltar = superponer();
    const previo = document.activeElement as HTMLElement | null;
    caja.current?.querySelector<HTMLElement>('button, input')?.focus();
    const fuera = (evento: PointerEvent): void => {
      if (!caja.current?.contains(evento.target as Node)) cerrar();
    };
    document.addEventListener('pointerdown', fuera, true);
    return () => {
      document.removeEventListener('pointerdown', fuera, true);
      soltar();
      previo?.focus();
    };
  }, []);

  const poner = (peticion: PeticionTemporizador): void => {
    void window.katxi.pedir('temporizador:poner', peticion);
    cerrar();
  };

  return (
    <div
      class="menu"
      role="dialog"
      aria-label={t('temp.titulo')}
      ref={caja}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        cerrar();
      }}
    >
      <h2>{t('temp.titulo')}</h2>
      {estado.tipo !== 'apagado' && (
        <p class="nota">{estado.tipo === 'hora' ? <Cuenta fin={estado.fin} /> : t('temp.quedaCancion')}</p>
      )}
      <div class="menu-opciones">
        {MINUTOS.map((minutos) => (
          <Boton
            key={minutos}
            onClick={() => poner({ tipo: 'minutos', minutos, suspender: suspender.value })}
          >
            {t('temp.minutos', { n: minutos })}
          </Boton>
        ))}
        <Boton onClick={() => poner({ tipo: 'cancion', suspender: suspender.value })}>
          {t('temp.cancion')}
        </Boton>
      </div>
      <label class="menu-casilla">
        <input
          type="checkbox"
          checked={suspender.value}
          onChange={(e) => (suspender.value = e.currentTarget.checked)}
        />
        {t('temp.suspender')}
      </label>
      {estado.tipo !== 'apagado' && (
        <Boton icono="cerrar" onClick={() => poner({ tipo: 'apagado' })}>
          {t('temp.quitar')}
        </Boton>
      )}
    </div>
  );
}

export function BotonTemporizador() {
  const abierto = useSignal(false);
  return (
    <div class="ancla prescindible">
      <BotonIcono
        icono="temporizador"
        etiqueta={t('temp.titulo')}
        activo={temporizador.value.tipo !== 'apagado'}
        onClick={() => (abierto.value = !abierto.value)}
      />
      {abierto.value && <Menu cerrar={() => (abierto.value = false)} />}
    </div>
  );
}
