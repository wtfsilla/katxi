import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

const raiz = import.meta.dirname;
const alias = {
  '@shared': resolve(raiz, 'src/shared'),
  '@main': resolve(raiz, 'src/main'),
  '@apple': resolve(raiz, 'src/apple'),
  '@ui': resolve(raiz, 'src/ui'),
};

/** Commit this copy was built from, to know which version is in front of you. */
function revision(): string {
  try {
    const git = (...orden: string[]): string =>
      execFileSync('git', orden, { cwd: raiz, encoding: 'utf8' }).trim();
    return `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain', 'src') ? ' modified' : ''}`;
  } catch {
    // No git, or not inside a repository.
    return '';
  }
}

// Everything goes into the bundle: the final package carries no node_modules.
const sinExternas = { externalizeDeps: false } as const;

export default defineConfig({
  main: {
    resolve: { alias },
    define: { REVISION_KATXI: JSON.stringify(revision()) },
    build: {
      ...sinExternas,
      rollupOptions: {
        input: {
          index: resolve(raiz, 'src/main/index.ts'),
          cli: resolve(raiz, 'src/main/cli/program.ts'),
          scanner: resolve(raiz, 'src/main/library/scanner-process.ts'),
        },
        output: { format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: '[name]-[hash].cjs' },
      },
    },
  },
  preload: {
    resolve: { alias },
    build: {
      ...sinExternas,
      // Apple's hook is serialized with toString(): minifying it would make it impossible to debug.
      minify: false,
      rollupOptions: {
        input: {
          window: resolve(raiz, 'src/preload/window.ts'),
          apple: resolve(raiz, 'src/apple/preload.ts'),
        },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve(raiz, 'src/ui'),
    resolve: { alias },
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    build: {
      target: 'esnext',
      minify: true,
      cssMinify: true,
      modulePreload: { polyfill: false },
      rollupOptions: {
        input: {
          index: resolve(raiz, 'src/ui/index.html'),
          mini: resolve(raiz, 'src/ui/mini.html'),
        },
      },
    },
  },
});
