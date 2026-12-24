import type { AccionAtajo } from '@shared/shortcuts';
import { accionDe, combinacion, esTeclaDeEscritura } from '@shared/shortcuts';
import { alternarPanel, buscadorAbierto, cambiarConfig, config, irA, ordenar, ruta, volver } from './store';

/** What each shortcut does. Quick search offers the same actions. */
export const ACCIONES: Record<AccionAtajo, () => void> = {
  alternar: () => ordenar({ tipo: 'alternar' }),
  siguiente: () => ordenar({ tipo: 'siguiente' }),
  anterior: () => ordenar({ tipo: 'anterior' }),
  adelantar: () => ordenar({ tipo: 'desplazar', ms: 10_000 }),
  retroceder: () => ordenar({ tipo: 'desplazar', ms: -10_000 }),
  'subir-volumen': () => ordenar({ tipo: 'volumen-relativo', delta: 0.05 }),
  'bajar-volumen': () => ordenar({ tipo: 'volumen-relativo', delta: -0.05 }),
  silenciar: () => ordenar({ tipo: 'silenciar' }),
  aleatorio: () => ordenar({ tipo: 'aleatorio' }),
  repetir: () => ordenar({ tipo: 'repetir' }),
  favorita: () => ordenar({ tipo: 'favorita' }),
  buscador: () => (buscadorAbierto.value = !buscadorAbierto.value),
  reproduciendo: () => (ruta.value === 'reproduciendo' ? volver() : irA('reproduciendo')),
  letras: () => alternarPanel('letras'),
  cola: () => alternarPanel('cola'),
  mini: () => void window.katxi.pedir('mini:alternar'),
  lateral: () => cambiarConfig({ aspecto: { lateralOculta: !config.value.aspecto.lateralOculta } }),
  ajustes: () => irA('ajustes'),
  recargar: () => void window.katxi.pedir('apple:navegar', 'recargar'),
};

const escribiendo = (elemento: EventTarget | null): boolean =>
  elemento instanceof HTMLElement &&
  elemento.matches(
    'input:not([type=range], [type=checkbox], [type=radio]), textarea, select, [contenteditable]',
  );

/**
 * A button keeps the focus after being clicked with the mouse. Whoever plays a song and then hits Space wants
 * to pause it, not to press that button again. With the Tab key, on the other hand, they do.
 */
let porTeclado = false;
document.addEventListener('pointerdown', () => (porTeclado = false), true);
document.addEventListener(
  'keydown',
  ({ key }) => {
    if (key === 'Tab') porTeclado = true;
  },
  true,
);

/** Space, Enter and the arrows belong to the focused control, if it uses them. */
const esDelControl = (elemento: EventTarget | null, codigo: string): boolean => {
  if (!(elemento instanceof HTMLElement)) return false;
  if (codigo.startsWith('Arrow'))
    return elemento.matches('input[type=range], [role=radio], input[type=radio]');
  if (!['Space', 'Enter'].includes(codigo)) return false;
  if (elemento.matches('input, select, [role=option]')) return true;
  return (
    elemento.matches('button, a') && (porTeclado || elemento.closest('[role=dialog], [role=menu]') !== null)
  );
};

/** While a new shortcut is being recorded, the others do not act. */
let suspendidos = false;
export const suspenderAtajos = (si: boolean): void => {
  suspendidos = si;
};

document.addEventListener('keydown', (evento) => {
  if (suspendidos || evento.defaultPrevented || evento.isComposing) return;
  const { atajos } = config.value;
  const accion = accionDe(
    atajos,
    combinacion({
      codigo: evento.code,
      ctrl: evento.ctrlKey,
      alt: evento.altKey,
      mayus: evento.shiftKey,
      meta: evento.metaKey,
    }),
  );
  if (!accion) return;
  if (
    esTeclaDeEscritura(atajos[accion]) &&
    (escribiendo(evento.target) || esDelControl(evento.target, evento.code))
  ) {
    return;
  }
  // Holding down only makes sense for those that move little by little.
  if (evento.repeat && !/volumen|adelantar|retroceder/.test(accion)) return;
  evento.preventDefault();
  ACCIONES[accion]();
});

window.katxi.alRecibir('atajo', (accion) => ACCIONES[accion]());
