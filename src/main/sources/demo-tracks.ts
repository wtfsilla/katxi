import type { Pista } from '@shared/types';

/** Made-up songs, artists and albums. Any resemblance is a coincidence. */
interface AlbumFalso {
  clave: string;
  titulo: string;
  artista: string;
  fecha: string;
  genero: string;
  canciones: [titulo: string, segundos: number, artista?: string][];
}

const ALBUMES: AlbumFalso[] = [
  {
    clave: 'marea',
    titulo: 'Marea baja',
    artista: 'Lucía Varela',
    fecha: '2024-03-15',
    genero: 'Indie pop',
    canciones: [
      ['Farolas de sal', 214],
      ['Marea baja', 187],
      ['El último ferry', 241],
    ],
  },
  {
    clave: 'hierro',
    titulo: 'Ciudad de hierro',
    artista: 'Los Turnos de Noche',
    fecha: '2019-10-04',
    genero: 'Rock',
    canciones: [
      ['Fábrica nº 7', 198],
      ['Relevo de las seis', 226, 'Los Turnos de Noche y Marta Quiles'],
    ],
  },
  {
    clave: 'orbita',
    titulo: 'Órbita lenta',
    artista: 'Kaori & Vidal',
    fecha: '2022-06-21',
    genero: 'Electrónica',
    canciones: [
      ['Perigeo', 312],
      ['Órbita lenta (con una introducción larguísima para comprobar cómo se corta el título)', 275],
    ],
  },
  {
    clave: 'jardin',
    titulo: 'Jardín de invierno',
    artista: 'Cuarteto Almendro',
    fecha: '2016-01-22',
    genero: 'Jazz',
    canciones: [
      ['Almendro en flor', 345],
      ['Invernadero', 402],
    ],
  },
  {
    clave: 'neon',
    titulo: 'Neón y asfalto',
    artista: 'Turbo Nébula',
    fecha: '2021-11-12',
    genero: 'Synthwave',
    canciones: [
      ['Carretera 303', 233],
      ['Neón y asfalto', 256],
    ],
  },
  {
    clave: 'tierra',
    titulo: 'Tierra adentro',
    artista: 'Joana Riera',
    fecha: '2023-09-01',
    genero: 'Folk',
    canciones: [
      ['La casa del pozo', 178],
      ['Tierra adentro', 209],
    ],
  },
];

export const CARATULAS_SIMULADAS = ALBUMES.map((album) => album.clave);

export const PISTAS_SIMULADAS: Pista[] = ALBUMES.flatMap((album) =>
  album.canciones.map(([titulo, segundos, artista], i): Pista => ({
    id: `${album.clave}-${i + 1}`,
    fuente: 'simulada',
    titulo,
    artista: artista ?? album.artista,
    album: album.titulo,
    artistaAlbum: album.artista,
    duracionMs: segundos * 1000,
    caratula: `katxi://app/caratula/simulada/${album.clave}`,
    numero: i + 1,
    disco: 1,
    generos: [album.genero],
    fecha: album.fecha,
    explicita: album.clave === 'neon' && i === 0,
  })),
);
