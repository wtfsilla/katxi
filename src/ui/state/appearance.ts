import { computed, effect, signal } from '@preact/signals';
import { acentoDe, relleno } from './color';
import { tinte } from './palette';
import { aspecto, config, css } from './store';

/** Turns theme, mode and accent into CSS attributes and variables on the document. */
export const acento = computed(() => {
  const { origenAcento, acento: propio } = config.value.aspecto;
  if (origenAcento === 'tema') return null;
  if (origenAcento === 'caratula') return tinte.value && acentoDe(tinte.value, aspecto.value.oscuro);
  return origenAcento === 'sistema' ? aspecto.value.acentoSistema : propio;
});

/** In a narrow window the wide sidebar would eat up the content: it stays as the icon one. */
const cabeAncha = matchMedia('(width >= 760px)');
const hayAncho = signal(cabeAncha.matches);
cabeAncha.addEventListener('change', () => (hayAncho.value = cabeAncha.matches));
export const lateralAncha = computed(() => config.value.aspecto.lateral === 'ancha' && hayAncho.value);

effect(() => {
  const { dataset, style } = document.documentElement;
  const { tema, esquinas, paneles, densidad, progreso, animaciones, fuente } = config.value.aspecto;
  const lateral = lateralAncha.value ? 'ancha' : 'estrecha';
  Object.assign(dataset, { tema, esquinas, paneles, lateral, densidad, progreso });
  dataset['animaciones'] = animaciones ? 'si' : 'no';
  if (fuente) style.setProperty('--fuente', `'${fuente}'`);
  else style.removeProperty('--fuente');
  dataset['modo'] = aspecto.value.oscuro ? 'oscuro' : 'claro';
  if (acento.value) {
    style.setProperty('--acento', acento.value);
    const { fondo, texto } = relleno(acento.value);
    style.setProperty('--acento-relleno', fondo);
    style.setProperty('--sobre-acento', texto);
  } else {
    style.removeProperty('--acento');
    style.removeProperty('--acento-relleno');
    style.removeProperty('--sobre-acento');
  }
});

/** Height of a row in long lists. The same number as `--fila`: only what is seen is painted. */
const ALTOS = { compacta: 46, normal: 54, amplia: 64 };
export const altoFila = computed(() => ALTOS[config.value.aspecto.densidad]);

// The custom sheet goes last so that it overrides the others. As a constructed sheet it does not need to
// relax the content policy, which forbids inline styles.
const hoja = new CSSStyleSheet();
document.adoptedStyleSheets.push(hoja);
effect(() => {
  hoja.replaceSync(css.value);
});
