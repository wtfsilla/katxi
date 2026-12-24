import { VARIOS_ARTISTAS } from '@shared/library';
import { idioma, t } from './store';

/** Compilations and untagged files have a name that depends on the language. */
export const nombreArtista = (nombre: string | undefined): string =>
  !nombre ? t('local.artistaDesconocido') : nombre === VARIOS_ARTISTAS ? t('local.variosArtistas') : nombre;

/** The quality arrives written with a decimal comma: "44,1 kHz". */
export const textoCalidad = (calidad: string | undefined): string | undefined =>
  idioma.value.startsWith('en') ? calidad?.replace(/(\d),(\d)/g, '$1.$2') : calidad;
