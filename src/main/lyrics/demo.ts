import type { Letra } from '@shared/lyrics';
import type { Pista } from '@shared/types';

/** Made-up lines for the demo source, spread over the song. */
const VERSOS = [
  'La sal en las farolas',
  'dibuja un mapa sin ciudad,',
  'y el puerto guarda las horas',
  'que nadie vino a reclamar.',
  '',
  'Si vuelves cuando baje la marea,',
  'encontrarás la puerta abierta,',
  'un vaso de agua en la escalera',
  'y mi canción a medio hacer.',
  '',
  'Que suene lento, que suene bajo,',
  'que el último ferry no tiene prisa;',
  'que aquí el invierno llega despacio',
  'y se va siempre sin avisar.',
  '',
  'La sal en las farolas',
  'ya sabe el nombre de los dos,',
  'y el mar, que nunca pregunta,',
  'se queda a oír la canción.',
];

export function letraSimulada(pista: Pista): Omit<Letra, 'clave' | 'desfaseMs'> {
  const [clave = '', numero = '1'] = pista.id.split('-');
  if (clave === 'jardin') return { estado: 'instrumental', origen: 'demostracion', lineas: [], texto: '' };
  if (clave === 'hierro') return { estado: 'no-hay', origen: null, lineas: [], texto: '' };
  const texto = VERSOS.join('\n');
  // A song with lyrics but no times, to see that case too.
  if (clave === 'tierra') return { estado: 'hay', origen: 'demostracion', lineas: [], texto };
  const inicio = 2000 + Number(numero) * 1000;
  const lineas = [...VERSOS, '', ...VERSOS].map((verso, i) => {
    const ms = inicio + i * 3200;
    const trozos = verso.match(/\S+\s*/g) ?? [];
    // They are sung in the first two and a half seconds, and then a breath.
    const palabras = trozos.map((trozo, j) => ({
      ms: ms + Math.round((j * 2500) / trozos.length),
      texto: trozo,
    }));
    return { ms, texto: verso, ...(palabras.length > 1 ? { palabras } : {}) };
  });
  return { estado: 'hay', origen: 'demostracion', lineas, texto };
}
