# katxi

**A music player for Linux, with Apple Music and your own files.** Synced lyrics, an equalizer, a miniplayer, themes, and
proper integration with KDE, GNOME and Hyprland. Made for all types of linux-based systems.

[Español](docs/README.es.md)

![The “Playing” screen](docs/screenshots/now-playing.webp)

> Free, independent project, not affiliated with Apple. You need an active Apple Music subscription. Music plays through
> Apple's official web player and Widevine: katxi does not download songs or touch the protection, and Apple does not offer
> lossless or offline playback on Linux. Apple's terms ask that its services be used with its own software: using katxi with
> your account is your decision.

## What it does

- **Apple Music** through the official web player, at the best quality the web offers (256 kbps AAC).
- **Your own files**: FLAC, MP3, OGG, M4A and OPUS, gapless and at their original sample rate, with playlists, M3U and
  ReplayGain.
- **Ten-band equalizer** for everything, with AutoEq headphone corrections and an output selector.
- **Synced lyrics** from LRCLIB or Apple Music, even word by word, an always-on-top miniplayer, quick search (Ctrl+K) and a
  sleep timer.
- **Your playlists at hand**: in the sidebar and in quick search, and one click on a song plays the whole playlist, shuffled.
- **Favorites** in one click: your Apple Music ones, and a playlist for your own files.
- **Yours**: eleven themes, accent color from the desktop or the cover, a sidebar you can hide, spacing, corners, typeface
  and your own CSS.
- **Desktop integration**: media keys, Plasma panel, KRunner, tray, notifications, global shortcuts, “Open with” and
  Waybar. Native Wayland.
- **Last.fm, ListenBrainz and Discord** if you want them, and listening statistics that never leave your computer.
- **In English, Spanish and Galician.**

| Statistics                                      | Equalizer                                     |
| ----------------------------------------------- | --------------------------------------------- |
| ![Statistics](docs/screenshots/statistics.webp) | ![Equalizer](docs/screenshots/equalizer.webp) |

These two screenshots use the demo mode, with made-up songs and covers.

## Install

Everything is in **[Downloads](https://github.com/wtfsilla/katxi/releases/latest)**. Get the file for your system, open a
terminal in that folder and run:

| System                                  | File           | Command                                                  |
| --------------------------------------- | -------------- | -------------------------------------------------------- |
| **Arch, CachyOS**, EndeavourOS, Manjaro | `.pkg.tar.zst` | `sudo pacman -U ./katxi-*.pkg.tar.zst`                   |
| Debian, Ubuntu, Linux Mint, Pop!\_OS    | `.deb`         | `sudo apt install ./katxi-*.deb`                         |
| Fedora                                  | `.rpm`         | `sudo dnf install ./katxi-*.rpm`                         |
| openSUSE                                | `.rpm`         | `sudo zypper install --allow-unsigned-rpm ./katxi-*.rpm` |
| Any other                               | `.AppImage`    | Make it executable and open it                           |

Open **katxi** from the application menu, sign in to Apple Music and play something. The first time, it downloads Widevine
from Google's servers. To update, do the same with the new version.

katxi is made and tested mostly on Arch and CachyOS with KDE Plasma. It works the same on the others, but has seen less use.
It is only for 64-bit Intel or AMD computers.

### Build it yourself on Arch based systems

```bash
sudo pacman -S --needed base-devel git
```

```bash
git clone https://github.com/wtfsilla/katxi.git
```

```bash
cd katxi/packaging/arch
```

```bash
makepkg -si
```

To update it, run `git pull` and then `makepkg -sifC` in that same folder.

## Privacy

katxi has no telemetry, no ads and no servers of its own. You sign in on Apple's page: katxi never sees or stores your
password. It only connects to:

- **Apple**, when you use Apple Music.
- **Google**, to download Widevine.
- **LRCLIB**, to look for lyrics. It receives the title, artist, album and duration. You can turn it off in Settings.
- **Last.fm, ListenBrainz and Discord**, only if you set them up.

## From the terminal

```bash
katxi status
```

There is also `play`, `pause`, `next`, `previous`, `favorite`, `volume 50`, `seek +10`… `katxi help` lists them all.

<details>
<summary>Example for Waybar</summary>

In `~/.config/waybar/config.jsonc`, with `"custom/katxi"` in the list of modules:

```jsonc
"custom/katxi": {
  "exec": "katxi status --json --follow",
  "return-type": "json",
  "format": "{icon} {}",
  "format-icons": { "playing": "▶", "paused": "⏸", "stopped": "" },
  "escape": true,
  "max-length": 45,
  "on-click": "katxi toggle",
  "on-click-right": "katxi show"
}
```

</details>

## When something goes wrong

Check for a new version. If it keeps happening, [tell us on GitHub](https://github.com/wtfsilla/katxi/issues), in English or
Spanish.

Apple may change its website at any time. If that breaks the connection, katxi tells you and the website keeps working inside
as in a browser.

## The code

Made with Electron and TypeScript. With [Node.js](https://nodejs.org) 22.12 or later, `npm ci && npm run setup` and then
`npm run start`; `npm run demo` opens it without an account, with made-up songs. Folders and comments are in English; the
names inside the code are in Spanish.

## License and credits

katxi is free software under the [GPL 3.0 or later](LICENSE). Use it for free, see how it is made, change it and share it. If
you share a copy or your own version, it must be under this same license, with its source code and keeping the authorship:
nobody can close it or keep it for themselves.

The name “katxi” and its icon belong to this project. If you share a modified version, give it another name and icon so that
nobody confuses them (GPL section 7). “Apple Music” is a trademark of Apple Inc., named here only to say what katxi works
with. The cover in the first screenshot belongs to its owners.

- [castLabs Electron](https://github.com/castlabs/electron-releases) (MIT), which makes Widevine possible.
- [Sidra](https://github.com/wimpysworld/sidra) (Blue Oak Model License 1.0.0) was a reference for how the Apple Music website
  behaves in Electron. No code was copied.
- [AutoEq](https://github.com/jaakkopasanen/AutoEq) (MIT): the format of the headphone corrections, without its data.
- Lyrics from [LRCLIB](https://lrclib.net). Icons from [Lucide](https://lucide.dev) (ISC).
- Palettes from [Catppuccin](https://catppuccin.com), [Tokyo Night](https://github.com/enkia/tokyo-night-vscode-theme),
  [Dracula](https://draculatheme.com), [Gruvbox](https://github.com/morhetz/gruvbox), [Rosé Pine](https://rosepinetheme.com)
  and [Nord](https://www.nordtheme.com).
- The libraries inside, with their licenses: [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
