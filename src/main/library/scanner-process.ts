import type { EncargoEscaner } from './scanner';
import { escanear } from './scanner';

/** Entry point of the separate process (`utilityProcess`). */
process.parentPort.once('message', ({ data }: { data: EncargoEscaner }) => {
  escanear(data, (informe) => process.parentPort.postMessage(informe))
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      console.error(error);
      process.exit(1);
    });
});
