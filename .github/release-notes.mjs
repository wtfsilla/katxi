// The notes for a release, taken from CHANGELOG.md. Used by the "Release" workflow.
//   node .github/release-notes.mjs 1.0.0
import { readFileSync } from 'node:fs';

const [, , version] = process.argv;
const apartados = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m);
const [, ...lineas] = apartados.find((texto) => texto.startsWith(`${version}\n`))?.split('\n') ?? [];
if (lineas.length === 0) throw new Error(`CHANGELOG.md says nothing about ${version}`);
console.log(`${lineas.join('\n').trim()}

## Install

| System | Command |
| --- | --- |
| Arch, CachyOS | \`sudo pacman -U ./katxi-${version}-1-x86_64.pkg.tar.zst\` |
| Debian, Ubuntu, Mint | \`sudo apt install ./katxi-${version}-amd64.deb\` |
| Fedora | \`sudo dnf install ./katxi-${version}-x86_64.rpm\` |
| openSUSE | \`sudo zypper install --allow-unsigned-rpm ./katxi-${version}-x86_64.rpm\` |
| Any other | Make the AppImage executable and open it |`);
