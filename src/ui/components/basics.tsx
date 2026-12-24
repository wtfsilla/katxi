import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import type { NombreIcono } from './icons';
import { ICONOS, RELLENOS } from './icons';

export function Icono({ nombre, lado = 20 }: { nombre: NombreIcono; lado?: number }) {
  return (
    <svg
      class="icono"
      width={lado}
      height={lado}
      viewBox="0 0 24 24"
      fill={RELLENOS.has(nombre) ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONOS[nombre] }}
    />
  );
}

interface PropsBotonIcono {
  icono: NombreIcono;
  etiqueta: string;
  onClick: (evento: MouseEvent) => void;
  activo?: boolean | undefined;
  deshabilitado?: boolean | undefined;
  lado?: number;
  clase?: string;
}

/** Icon-only button. The label serves as tooltip and accessible name. */
export function BotonIcono({
  icono,
  etiqueta,
  onClick,
  activo,
  deshabilitado,
  lado,
  clase,
}: PropsBotonIcono) {
  return (
    <button
      type="button"
      class={`boton-icono ${clase ?? ''}`}
      title={etiqueta}
      aria-label={etiqueta}
      aria-pressed={activo}
      disabled={deshabilitado}
      onClick={onClick}
    >
      <Icono nombre={icono} lado={lado ?? 20} />
    </button>
  );
}

export function Boton(props: {
  children: ComponentChildren;
  onClick: () => void;
  icono?: NombreIcono;
  principal?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      class={props.principal ? 'boton boton-principal' : 'boton'}
      disabled={props.deshabilitado}
      onClick={props.onClick}
    >
      {props.icono && <Icono nombre={props.icono} lado={16} />}
      <span>{props.children}</span>
    </button>
  );
}

/** Settings row: name and explanation on the left, control on the right. */
export function Fila(props: {
  titulo: string;
  nota?: string | undefined;
  children: (ids: { id: string; describe: string | undefined }) => ComponentChildren;
}) {
  const id = useId();
  const describe = props.nota ? `${id}-nota` : undefined;
  return (
    <div class="fila">
      <div class="fila-texto">
        <label for={id}>{props.titulo}</label>
        {props.nota && <p id={describe}>{props.nota}</p>}
      </div>
      <div class="fila-control">{props.children({ id, describe })}</div>
    </div>
  );
}

export function FilaInterruptor(props: {
  titulo: string;
  nota?: string;
  activo: boolean;
  onCambio: (activo: boolean) => void;
  deshabilitado?: boolean;
}) {
  return (
    <Fila titulo={props.titulo} nota={props.nota}>
      {({ id, describe }) => (
        <input
          type="checkbox"
          role="switch"
          class="interruptor"
          id={id}
          aria-describedby={describe}
          checked={props.activo}
          disabled={props.deshabilitado}
          onChange={(e) => props.onCambio(e.currentTarget.checked)}
        />
      )}
    </Fila>
  );
}

export function FilaSelector<T extends string>(props: {
  titulo: string;
  nota?: string;
  valor: T;
  opciones: readonly (readonly [T, string])[];
  onCambio: (valor: T) => void;
}) {
  return (
    <Fila titulo={props.titulo} nota={props.nota}>
      {({ id, describe }) => (
        <select
          id={id}
          class="selector"
          aria-describedby={describe}
          value={props.valor}
          onChange={(e) => props.onCambio(e.currentTarget.value as T)}
        >
          {props.opciones.map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </select>
      )}
    </Fila>
  );
}

interface PropsDeslizador {
  valor: number;
  max: number;
  paso?: number;
  min?: number;
  etiqueta: string;
  texto: string;
  clase?: string;
  deshabilitado?: boolean;
  id?: string;
  /** While dragging. */
  onMover: (valor: number) => void;
  /** On release. If missing, `onMover` is used. */
  onSoltar?: (valor: number) => void;
}

/** Native slider (keyboard and screen readers included) with the covered stretch in color. */
export function Deslizador(props: PropsDeslizador) {
  const { valor, max, min = 0 } = props;
  const parte = max > min ? Math.min(1, Math.max(0, (valor - min) / (max - min))) : 0;
  return (
    <input
      type="range"
      id={props.id}
      class={`deslizador ${props.clase ?? ''}`}
      min={min}
      max={max}
      step={props.paso ?? 1}
      value={valor}
      disabled={props.deshabilitado}
      aria-label={props.etiqueta}
      aria-valuetext={props.texto}
      style={{ '--parte': String(parte) }}
      onInput={(e) => props.onMover(e.currentTarget.valueAsNumber)}
      onChange={(e) => props.onSoltar?.(e.currentTarget.valueAsNumber)}
    />
  );
}
