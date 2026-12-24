import type { ComponentChildren } from 'preact';

interface Props {
  children?: ComponentChildren;
  titulo?: string;
  /** Only screen reader users hear the title: at a glance it is already clear what it is. */
  oculto?: boolean;
  /** Shorter, so as not to take space from what is below. */
  compacto?: boolean;
}

/** Title and tabs of a screen. It goes inside its card, with the content it governs. */
export function Encabezado({ children, titulo, oculto, compacto }: Props) {
  return (
    <header class={`encabezado ${compacto ? 'encabezado-compacto' : ''}`}>
      {titulo && <h1 class={oculto ? 'solo-lectores' : ''}>{titulo}</h1>}
      {children}
    </header>
  );
}
