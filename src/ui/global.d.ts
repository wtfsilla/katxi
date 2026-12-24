import type { PuenteKatxi } from '@shared/ipc';

declare global {
  interface Window {
    /** Exposed by `src/preload/window.ts`. */
    readonly katxi: PuenteKatxi;
  }
}
