import type { Pista } from '@shared/types';
import type { HistorialEscuchas } from './statistics';

const DIA_MS = 86_400_000;
const DIAS = 420;
/** How much is played at each hour: little at night, some in the morning and mostly in the afternoon. */
const POR_HORA = [1, 0, 0, 0, 0, 0, 1, 4, 7, 5, 3, 3, 2, 3, 4, 4, 5, 7, 9, 10, 9, 7, 5, 3];

/** Repeatable randomness: the demo always shows the same thing. */
function azar(semilla: number): () => number {
  let x = semilla;
  return () => {
    x = (x * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return x / 4_294_967_296;
  };
}

/** A good year of made-up listening, so that demo mode has statistics to show. */
export function sembrarHistorial(
  historial: HistorialEscuchas,
  pistas: readonly Pista[],
  ahora = Date.now(),
): void {
  const suerte = azar(7);
  const total = POR_HORA.reduce((a, b) => a + b, 0);
  const elegirHora = (): number => {
    let resto = suerte() * total;
    return Math.max(
      0,
      POR_HORA.findIndex((peso) => (resto -= peso) < 0),
    );
  };
  for (let hace = DIAS; hace >= 0; hace--) {
    const dia = new Date(ahora - hace * DIA_MS);
    const finde = dia.getDay() % 6 === 0;
    // The odd day without music, and less the further back: the habit grows.
    if (hace > 9 && suerte() < 0.18) continue;
    const cuantas = Math.round((finde ? 9 : 5) * (0.4 + suerte()) * (1 - (hace / DIAS) * 0.6)) + 1;
    for (let i = 0; i < cuantas; i++) {
      // Squared: a few songs are repeated a lot, as in real life.
      const pista = pistas[Math.floor(suerte() ** 2 * pistas.length)];
      const inicio = new Date(dia).setHours(elegirHora(), Math.floor(suerte() * 60), 0, 0);
      if (!pista || inicio > ahora) continue;
      historial.apuntar({ pista, inicio, escuchadoMs: pista.duracionMs * (0.6 + suerte() * 0.4) });
    }
  }
}
