/** Songs and playlists dropped on the window: they play right away. */

const traeArchivos = (evento: DragEvent): boolean => evento.dataTransfer?.types.includes('Files') ?? false;

document.addEventListener('dragover', (evento) => {
  if (!traeArchivos(evento) || !evento.dataTransfer) return;
  evento.preventDefault();
  evento.dataTransfer.dropEffect = 'copy';
});

document.addEventListener('drop', (evento) => {
  if (!traeArchivos(evento)) return;
  evento.preventDefault();
  // A cover dragged from the window itself is also "a file", but without a path.
  const rutas = [...(evento.dataTransfer?.files ?? [])].map((f) => window.katxi.rutaDe(f)).filter(Boolean);
  if (rutas.length > 0) void window.katxi.pedir('archivos:abrir', rutas.slice(0, 1000));
});
