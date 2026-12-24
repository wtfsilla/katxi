import { rmSync } from 'node:fs';
import { join } from 'node:path';

/** Packaging: the folder used by the PKGBUILD, and the AppImage. */
const { version } = await import('../node_modules/electron/package.json', { with: { type: 'json' } }).then(
  (m) => m.default,
);

export default {
  appId: 'io.github.wtfsilla.katxi',
  productName: 'katxi',
  copyright: 'GPL-3.0-or-later. Not affiliated with Apple',
  // The castLabs Electron already fetched by `npm run setup`, without downloading it again.
  electronVersion: version,
  electronDist: 'node_modules/electron/dist',
  electronLanguages: ['es', 'en-US'],
  directories: { output: 'dist', buildResources: 'assets' },
  // Everything is compiled into `out/`: node_modules are not needed.
  files: ['out/**', 'package.json', '!node_modules/**'],
  extraResources: [{ from: 'assets', to: 'assets' }],
  extraFiles: ['LICENSE', 'THIRD-PARTY-LICENSES.txt'],
  asar: true,
  // Electron's sample application has no business here.
  afterPack: ({ appOutDir }) => rmSync(join(appOutDir, 'resources/default_app.asar'), { force: true }),
  npmRebuild: false,
  publish: null,
  linux: {
    executableName: 'katxi',
    target: ['AppImage'],
    icon: 'assets/icons',
    category: 'AudioVideo;Audio;Player;',
    synopsis: 'Listen to Apple Music and your own files',
    protocols: [{ name: 'Apple Music', schemes: ['itms', 'itmss', 'music', 'musics'] }],
    desktop: {
      entry: {
        Name: 'katxi',
        GenericName: 'Music Player',
        'GenericName[es]': 'Reproductor de música',
        'GenericName[gl]': 'Reprodutor de música',
        'Comment[es]': 'Escucha Apple Music y tus propios archivos',
        'Comment[gl]': 'Escoita Apple Music e os teus propios ficheiros',
        StartupWMClass: 'io.github.wtfsilla.katxi',
        SingleMainWindow: 'true',
      },
    },
  },
  // With the static runtime there is no need to install FUSE 2.
  toolsets: { appimage: '1.0.3' },
  appImage: { artifactName: 'katxi-${version}-${arch}.AppImage' },
};
