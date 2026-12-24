#!/bin/bash
# Places katxi, already built in dist/linux-unpacked, inside a folder shaped like the system. The Arch,
# Debian and Fedora packages all use it, so they carry the same things.
#   packaging/common/install.sh DESTINATION LICENSE_FOLDER
set -euo pipefail
cd "$(dirname "$0")/../.."
dest=$1 licenses=$2
id=io.github.wtfsilla.katxi common=packaging/common

install -d "$dest/opt"
cp -r dist/linux-unpacked "$dest/opt/katxi"
chmod -R u=rwX,go=rX "$dest/opt/katxi"
# Only used by kernels without user namespaces (linux-hardened, Ubuntu).
chmod 4755 "$dest/opt/katxi/chrome-sandbox"

install -Dm755 "$common/katxi.sh" "$dest/usr/bin/katxi"
install -Dm644 "$common/$id.desktop" -t "$dest/usr/share/applications"
# Results in KRunner. Plasma ignores it when katxi is not open.
install -Dm644 "$common/katxi.krunner.desktop" "$dest/usr/share/krunner/dbusplugins/katxi.desktop"
install -Dm644 "$common/$id.metainfo.xml" -t "$dest/usr/share/metainfo"
for icon in assets/icons/*.png; do
  install -Dm644 "$icon" "$dest/usr/share/icons/hicolor/$(basename "$icon" .png)/apps/$id.png"
done
install -Dm644 assets/katxi.svg "$dest/usr/share/icons/hicolor/scalable/apps/$id.svg"
install -Dm644 assets/katxi-symbolic.svg "$dest/usr/share/icons/hicolor/symbolic/apps/$id-symbolic.svg"

install -Dm644 "$common/katxi.fish" "$dest/usr/share/fish/vendor_completions.d/katxi.fish"
install -Dm644 "$common/katxi.bash" "$dest/usr/share/bash-completion/completions/katxi"
install -Dm644 "$common/_katxi" "$dest/usr/share/zsh/site-functions/_katxi"

install -d "$dest$licenses"
mv "$dest/opt/katxi/"{LICENSE*,THIRD-PARTY-LICENSES.txt} "$dest$licenses/"
