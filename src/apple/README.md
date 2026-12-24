# Apple Music module

Everything that depends on how `music.apple.com` is built lives in this folder and nowhere else:

| File              | What it holds                                                              |
| ----------------- | -------------------------------------------------------------------------- |
| `web.ts`          | Addresses, allowed domains, selectors and CSS.                             |
| `hook.ts`         | Function that runs inside the page and talks to the MusicKit instance.     |
| `channels.ts`     | Names of the IPC channels.                                                 |
| `messages.ts`     | Messages between the page and katxi, with their validation.                |
| `preload.ts`      | Minimal bridge between the page and the main process.                      |
| `view.ts`         | The view (persistent session, permissions, navigation, state of the hook). |
| `apple-source.ts` | The implementation of `Fuente`, the interface every music source shares.   |

If Apple changes something, the hook notices in its startup checks. If a critical one fails, katxi switches to a
**degraded** mode: it gives the page its own playback bar back, says so, and the website keeps working as in a browser.

Lines that are not crossed: tokens are not read (`developerToken`, `musicUserToken`), the DRM flow is not touched, and
audio is neither saved nor intercepted.
