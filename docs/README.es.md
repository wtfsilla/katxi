# katxi

**Reproductor de música para Linux, con Apple Music y tus propios archivos.** Con letras sincronizadas, ecualizador,
miniplayer, temas y todo integrado con KDE, GNOME y Hyprland. Pensada primero para Arch y CachyOS.

[English](../README.md)

![Pantalla «Sonando», con la carátula del disco](screenshots/now-playing.webp)

> Proyecto libre e independiente, sin relación con Apple. Hace falta una suscripción activa de Apple Music. La música suena
> con el reproductor web oficial de Apple y Widevine: katxi no descarga canciones ni toca la protección, y en Linux Apple
> no ofrece sonido sin pérdida ni descargas. Apple pide en sus condiciones usar sus servicios con su propio software: usar
> katxi con tu cuenta es decisión tuya.

## Qué hace

- **Apple Music** con el reproductor web oficial, a la mejor calidad que da la web (AAC a 256 kbps).
- **Tus archivos** FLAC, MP3, OGG, M4A y OPUS sin pausas entre canciones y a su frecuencia original, con listas propias,
  M3U y ReplayGain.
- **Ecualizador** de diez bandas para todo, con correcciones de AutoEq para tus auriculares y selector de salida.
- **Letras sincronizadas** de LRCLIB o de Apple Music, hasta palabra a palabra, miniplayer siempre visible, buscador rápido (Ctrl+K) y temporizador.
- **Tus listas a mano**: en la barra lateral y en el buscador, y con un clic en una canción suena la lista entera, en aleatorio.
- **Favoritas** con un clic: las de tu cuenta de Apple Music, y una lista propia para tus archivos.
- **A tu gusto**: once temas, color de acento del escritorio o de la carátula, barra lateral que se esconde, densidad,
  esquinas, tipo de letra y tu propio CSS.
- **Integración con el escritorio**: teclas multimedia, panel de Plasma, KRunner, bandeja, notificaciones, atajos
  globales, «Abrir con» y Waybar. Wayland nativo.
- **Last.fm, ListenBrainz y Discord**, si quieres, y estadísticas de escucha que no salen de tu equipo.
- **En español, gallego e inglés.**

| Estadísticas                                 | Ecualizador                                |
| -------------------------------------------- | ------------------------------------------ |
| ![Estadísticas](screenshots/statistics.webp) | ![Ecualizador](screenshots/equalizer.webp) |

Estas dos capturas son del modo de demostración, con canciones y carátulas inventadas.

## Instalar

Todo está en **[Descargas](https://github.com/wtfsilla/katxi/releases/latest)**. Baja el de tu sistema, abre la terminal
en esa carpeta y copia la orden:

| Sistema                                 | Archivo        | Orden                                                    |
| --------------------------------------- | -------------- | -------------------------------------------------------- |
| **Arch, CachyOS**, EndeavourOS, Manjaro | `.pkg.tar.zst` | `sudo pacman -U ./katxi-*.pkg.tar.zst`                   |
| Debian, Ubuntu, Linux Mint, Pop!\_OS    | `.deb`         | `sudo apt install ./katxi-*.deb`                         |
| Fedora                                  | `.rpm`         | `sudo dnf install ./katxi-*.rpm`                         |
| openSUSE                                | `.rpm`         | `sudo zypper install --allow-unsigned-rpm ./katxi-*.rpm` |
| Cualquier otra                          | `.AppImage`    | Dale permiso de ejecución y ábrela                       |

Abre **katxi** desde el menú de aplicaciones, inicia sesión en Apple Music y pon algo. La primera vez descarga Widevine
de los servidores de Google. Para actualizar, repite lo mismo con la versión nueva.

katxi está hecha y probada sobre todo en Arch y CachyOS con KDE Plasma. En las demás funciona igual, pero se ha usado menos.
Es solo para equipos de 64 bits Intel o AMD.

### Compilarla tú en Arch o CachyOS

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

Para actualizarla, desde esa misma carpeta, `git pull` y después `makepkg -sifC`.

## Privacidad

katxi no tiene telemetría, ni anuncios, ni servidores propios. La sesión se inicia en la página de Apple: katxi no ve ni
guarda tu contraseña. Solo se conecta con:

- **Apple**, cuando usas Apple Music.
- **Google**, para descargar Widevine.
- **LRCLIB**, para buscar letras. Le llegan el título, el artista, el álbum y la duración. Se puede apagar en Ajustes.
- **Last.fm, ListenBrainz y Discord**, solo si los configuras.

## Desde la terminal

```bash
katxi status
```

También `play`, `pause`, `next`, `previous`, `favorite`, `volume 50`, `seek +10`… Con `katxi help` salen todas.

<details>
<summary>Ejemplo para Waybar</summary>

En `~/.config/waybar/config.jsonc`, y con `"custom/katxi"` en la lista de módulos:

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

## Si algo falla

Mira si hay una versión nueva. Si sigue igual, [cuéntalo en GitHub](https://github.com/wtfsilla/katxi/issues).

Apple puede cambiar su web en cualquier momento. Si eso rompe la conexión, katxi avisa y la web sigue funcionando dentro
como en un navegador.

## El código

Hecha con Electron y TypeScript. Con [Node.js](https://nodejs.org) 22.12 o posterior, `npm ci && npm run setup` y después
`npm run start`; `npm run demo` la abre sin cuenta, con canciones inventadas. Las carpetas y los comentarios están en inglés, y
los nombres de dentro del código, en español.

## Licencia y créditos

katxi es software libre bajo la [GPL 3.0 o posterior](../LICENSE). Puedes usarla gratis, ver cómo está hecha, cambiarla y
compartirla. Si repartes una copia o una versión tuya, tiene que ser con esta misma licencia, con su código a la vista y
conservando la autoría: nadie puede cerrarla ni quedársela.

El nombre «katxi» y su icono son de este proyecto. Si repartes una versión modificada, ponle otro nombre y otro icono para
que nadie las confunda (artículo 7 de la GPL). «Apple Music» es una marca de Apple Inc.; aquí solo se nombra para decir con
qué funciona. La carátula de la primera captura es de sus dueños.

- [castLabs Electron](https://github.com/castlabs/electron-releases) (MIT), que hace posible Widevine.
- [Sidra](https://github.com/wimpysworld/sidra) (Blue Oak Model License 1.0.0) sirvió de referencia para entender cómo se
  comporta la web de Apple Music en Electron. No se ha copiado código.
- [AutoEq](https://github.com/jaakkopasanen/AutoEq) (MIT): formato de las correcciones de auriculares, sin sus datos.
- Letras de [LRCLIB](https://lrclib.net). Iconos de [Lucide](https://lucide.dev) (ISC).
- Paletas de [Catppuccin](https://catppuccin.com), [Tokyo Night](https://github.com/enkia/tokyo-night-vscode-theme),
  [Dracula](https://draculatheme.com), [Gruvbox](https://github.com/morhetz/gruvbox), [Rosé Pine](https://rosepinetheme.com)
  y [Nord](https://www.nordtheme.com).
- Las bibliotecas que van dentro, con sus licencias: [THIRD-PARTY-LICENSES.txt](../THIRD-PARTY-LICENSES.txt).
