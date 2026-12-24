/** Closed lists for the settings. Apart from the schema so that the interface does not load the validator. */
export const PAGINAS_INICIO = ['inicio', 'novedades', 'radio', 'biblioteca', 'ultima'] as const;
export const TEMAS = [
  'breeze',
  'cachyos',
  'carbon',
  'catppuccin',
  'tokio',
  'dracula',
  'gruvbox',
  'rosa',
  'nord',
  'noche',
  'contraste',
] as const;
/** Those dressed in the desktop's accent color. The others bring their own. */
export const TEMAS_SIN_ACENTO: readonly string[] = ['breeze', 'noche'];
/** Accent colors to choose at a glance. */
export const ACENTOS = [
  '#e93a9a',
  '#e93d58',
  '#e9643a',
  '#e8a33a',
  '#3dd425',
  '#00d3b8',
  '#3daee9',
  '#6a7de0',
  '#b875dc',
] as const;
