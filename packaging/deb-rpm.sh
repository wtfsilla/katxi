#!/bin/bash
# .deb (Debian, Ubuntu, Mint…) and .rpm (Fedora, openSUSE…) packages from dist/linux-unpacked.
#   npm run package && packaging/deb-rpm.sh
# Needs dpkg-deb and rpmbuild. Without rpmbuild, it only makes the .deb.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
summary='Music player with Apple Music and your own files'
web=https://github.com/wtfsilla/katxi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# ---------------------------------------------------------------- Debian, Ubuntu, Mint…

root=$work/deb
packaging/common/install.sh "$root" /usr/share/doc/katxi
mv "$root/usr/share/doc/katxi/LICENSE" "$root/usr/share/doc/katxi/copyright"
# Debian and Ubuntu renamed several libraries in 2024: either name will do.
dependencies=(
  'libasound2t64 | libasound2' 'libatk1.0-0t64 | libatk1.0-0' 'libatk-bridge2.0-0t64 | libatk-bridge2.0-0'
  'libatspi2.0-0t64 | libatspi2.0-0' 'libc6 (>= 2.25)' libcairo2 'libcups2t64 | libcups2' libdbus-1-3 libexpat1
  libgbm1 libgcc-s1 'libglib2.0-0t64 | libglib2.0-0' 'libgtk-3-0t64 | libgtk-3-0' libnspr4 libnss3
  libpango-1.0-0 libpulse0 libudev1 libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3
  libxkbcommon0 libxrandr2 xdg-utils
)
mkdir "$root/DEBIAN"
cat > "$root/DEBIAN/control" <<END
Package: katxi
Version: $version
Architecture: amd64
Maintainer: wtfsilla <wtfsilla@users.noreply.github.com>
Installed-Size: $(du -sk "$root" | cut -f1)
Depends: $(printf '%s, ' "${dependencies[@]}" | sed 's/, $//')
Recommends: mpv, pipewire-bin, pulseaudio-utils
Section: sound
Priority: optional
Homepage: $web
Description: $summary
 Apple Music through its official web player, your own files, synced lyrics, an
 equalizer and a miniplayer. Apple Music songs need an Apple Music subscription.
END
dpkg-deb --root-owner-group -Zxz --build "$root" "dist/katxi-$version-amd64.deb"

# ---------------------------------------------------------------- Fedora, openSUSE…

command -v rpmbuild > /dev/null || { echo 'no rpmbuild: skipping the .rpm' >&2; exit 0; }
root=$work/rpm
packaging/common/install.sh "$root" /usr/share/licenses/katxi
# Each distribution names packages its own way, but the libraries are called the same everywhere.
libraries=$(objdump -p dist/linux-unpacked/katxi | awk '/NEEDED/ && $2 !~ /^(libffmpeg|ld-linux)/ {print $2}')
cat > "$work/katxi.spec" <<END
Name: katxi
Version: $version
Release: 1
Summary: $summary
License: GPL-3.0-or-later
URL: $web
AutoReqProv: no
$(printf 'Requires: %s()(64bit)\n' $libraries libpulse.so.0)
Requires: xdg-utils
Recommends: mpv
Recommends: pipewire-utils
Recommends: pulseaudio-utils
# The Electron binary comes ready to use: touching it could only break it.
%global __os_install_post %{nil}
%global debug_package %{nil}
%define _build_id_links none

%description
Apple Music through its official web player, your own files, synced lyrics, an
equalizer and a miniplayer. Apple Music songs need an Apple Music subscription.

%install
cp -a $root/. %{buildroot}/

%files
%defattr(-,root,root)
%attr(4755,root,root) /opt/katxi/chrome-sandbox
%license /usr/share/licenses/katxi
/opt/katxi
/usr/bin/katxi
$(cd "$root" && find usr/share -type f ! -path '*/licenses/*' -printf '/%p\n')
END
rpmbuild --quiet -bb --target x86_64 --define "_topdir $work/rpmbuild" --define "_rpmdir $work/done" \
  "$work/katxi.spec"
mv "$work/done/x86_64/katxi-$version-1.x86_64.rpm" "dist/katxi-$version-x86_64.rpm"
