import type { Pista } from '@shared/types';
import { tienePagina } from '../state/navigate';
import { anadirAApple, listasEditables } from '../state/apple-playlists';
import { apple, estado, t } from '../state/store';
import { BotonIcono } from './basics';
import { preguntar } from './TextDialog';
import { opcionesListas } from './SongList';
import type { OpcionMenu } from './Menu';
import { abrirMenuJunto } from './Menu';

async function opcionesApple(pista: Pista): Promise<OpcionMenu[]> {
  const nueva = (): void =>
    preguntar({
      titulo: t('listas.nueva'),
      campo: { etiqueta: t('listas.nombre'), valor: '' },
      aceptar: t('listas.crear'),
      alAceptar: (nombre) => void anadirAApple(pista, { nombre }, nombre),
    });
  const editables = await listasEditables();
  // There may be hundreds: the one to create goes first.
  return [
    { texto: t('listas.nueva'), icono: 'mas', elegir: nueva },
    ...editables.map(({ id, titulo }) => ({
      texto: titulo,
      icono: 'lista' as const,
      elegir: () => void anadirAApple(pista, { lista: id }, titulo),
    })),
  ];
}

/**
 * Takes what is playing to one of your playlists: Apple Music's or your own, depending on where it comes
 * from.
 */
export function BotonLista() {
  const { pista } = estado.value;
  const deApple = pista?.fuente === 'apple' && apple.value.sesionIniciada;
  if (!pista || !(deApple || (pista.fuente === 'local' && tienePagina(pista)))) return null;
  const etiqueta = t('listas.anadirSuena');
  return (
    <BotonIcono
      clase="prescindible"
      icono="anadirLista"
      etiqueta={etiqueta}
      onClick={(evento) => {
        const boton = evento.currentTarget as HTMLElement;
        const abrir = (opciones: OpcionMenu[]): void => abrirMenuJunto(boton, etiqueta, opciones);
        if (deApple) void opcionesApple(pista).then(abrir);
        else abrir(opcionesListas([pista]));
      }}
    />
  );
}
