/** Lucide icons (ISC license, https://lucide.dev). */
import arrowLeft from 'lucide-static/icons/arrow-left.svg?raw';
import arrowRight from 'lucide-static/icons/arrow-right.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import appWindow from 'lucide-static/icons/app-window.svg?raw';
import circleAlert from 'lucide-static/icons/circle-alert.svg?raw';
import circleCheck from 'lucide-static/icons/circle-check.svg?raw';
import discAlbum from 'lucide-static/icons/disc-album.svg?raw';
import folderOpen from 'lucide-static/icons/folder-open.svg?raw';
import chevronDown from 'lucide-static/icons/chevron-down.svg?raw';
import clock from 'lucide-static/icons/timer.svg?raw';
import disc from 'lucide-static/icons/disc-3.svg?raw';
import externalLink from 'lucide-static/icons/external-link.svg?raw';
import keyboard from 'lucide-static/icons/keyboard.svg?raw';
import link from 'lucide-static/icons/link.svg?raw';
import listMusic from 'lucide-static/icons/list-music.svg?raw';
import list from 'lucide-static/icons/list.svg?raw';
import micVocal from 'lucide-static/icons/mic-vocal.svg?raw';
import minus from 'lucide-static/icons/minus.svg?raw';
import pictureInPicture from 'lucide-static/icons/picture-in-picture-2.svg?raw';
import plus from 'lucide-static/icons/plus.svg?raw';
import user from 'lucide-static/icons/user-round.svg?raw';
import audioLines from 'lucide-static/icons/audio-lines.svg?raw';
import pencil from 'lucide-static/icons/pencil.svg?raw';
import ellipsis from 'lucide-static/icons/ellipsis.svg?raw';
import listStart from 'lucide-static/icons/list-start.svg?raw';
import trash from 'lucide-static/icons/trash-2.svg?raw';
import history from 'lucide-static/icons/history.svg?raw';
import tags from 'lucide-static/icons/tags.svg?raw';
import hardDrive from 'lucide-static/icons/hard-drive.svg?raw';
import sliders from 'lucide-static/icons/sliders-vertical.svg?raw';
import chartColumn from 'lucide-static/icons/chart-column.svg?raw';
import share from 'lucide-static/icons/share-2.svg?raw';
import fileInput from 'lucide-static/icons/file-input.svg?raw';
import fileOutput from 'lucide-static/icons/file-output.svg?raw';
import heart from 'lucide-static/icons/heart.svg?raw';
import house from 'lucide-static/icons/house.svg?raw';
import info from 'lucide-static/icons/info.svg?raw';
import layoutGrid from 'lucide-static/icons/layout-grid.svg?raw';
import library from 'lucide-static/icons/library.svg?raw';
import panelLeft from 'lucide-static/icons/panel-left.svg?raw';
import palette from 'lucide-static/icons/palette.svg?raw';
import monitor from 'lucide-static/icons/monitor.svg?raw';
import music from 'lucide-static/icons/music-4.svg?raw';
import pause from 'lucide-static/icons/pause.svg?raw';
import play from 'lucide-static/icons/play.svg?raw';
import radio from 'lucide-static/icons/radio.svg?raw';
import infinity from 'lucide-static/icons/infinity.svg?raw';
import listPlus from 'lucide-static/icons/list-plus.svg?raw';
import repeat1 from 'lucide-static/icons/repeat-1.svg?raw';
import repeat from 'lucide-static/icons/repeat.svg?raw';
import rotate from 'lucide-static/icons/rotate-cw.svg?raw';
import search from 'lucide-static/icons/search.svg?raw';
import settings from 'lucide-static/icons/settings.svg?raw';
import shuffle from 'lucide-static/icons/shuffle.svg?raw';
import skipBack from 'lucide-static/icons/skip-back.svg?raw';
import skipForward from 'lucide-static/icons/skip-forward.svg?raw';
import triangleAlert from 'lucide-static/icons/triangle-alert.svg?raw';
import volume1 from 'lucide-static/icons/volume-1.svg?raw';
import volume2 from 'lucide-static/icons/volume-2.svg?raw';
import volumeX from 'lucide-static/icons/volume-x.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';

/** Keeps the drawing: the component provides the `<svg>`. */
const dibujo = (svg: string): string => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

const fuentes = {
  importar: fileInput,
  exportar: fileOutput,
  estadisticas: chartColumn,
  servicios: share,
  ecualizador: sliders,
  puntos: ellipsis,
  siguienteCola: listStart,
  papelera: trash,
  reciente: history,
  genero: tags,
  carpetaMusica: discAlbum,
  local: hardDrive,
  bajar: chevronDown,
  temporizador: clock,
  disco: disc,
  abrir: externalLink,
  atajo: keyboard,
  enlace: link,
  cola: listMusic,
  lista: list,
  lateral: panelLeft,
  letra: micVocal,
  menos: minus,
  mini: pictureInPicture,
  mas: plus,
  artista: user,
  reproduciendo: audioLines,
  editar: pencil,
  adelante: arrowRight,
  ajustes: settings,
  aleatorio: shuffle,
  alerta: triangleAlert,
  anterior: skipBack,
  atras: arrowLeft,
  biblioteca: library,
  buscar: search,
  carpeta: folderOpen,
  cerrar: x,
  correcto: circleCheck,
  error: circleAlert,
  escritorio: monitor,
  info,
  favorita: heart,
  favoritaPuesta: heart,
  inicio: house,
  marca: check,
  novedades: layoutGrid,
  nota: music,
  paleta: palette,
  pausar: pause,
  radio,
  recargar: rotate,
  anadirLista: listPlus,
  infinito: infinity,
  repetir: repeat,
  repetirUna: repeat1,
  reproducir: play,
  siguiente: skipForward,
  silencio: volumeX,
  ventana: appWindow,
  volumen: volume2,
  volumenBajo: volume1,
} as const;

export type NombreIcono = keyof typeof fuentes;

export const ICONOS = Object.fromEntries(
  Object.entries(fuentes).map(([nombre, svg]) => [nombre, dibujo(svg)]),
) as Record<NombreIcono, string>;

/** Playback controls are filled: they are recognized sooner. */
export const RELLENOS = new Set<NombreIcono>([
  'reproducir',
  'pausar',
  'siguiente',
  'anterior',
  'favoritaPuesta',
]);
