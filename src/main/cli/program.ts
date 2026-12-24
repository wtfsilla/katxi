import { version } from '../../../package.json';
import { ejecutarCli } from './client';

/** Entry point for `katxi play`, `katxi status`… */
void ejecutarCli(process.argv.slice(2), version).then((codigo) => process.exit(codigo));
