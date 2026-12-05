// Prepara la foto de una prenda: la reduce, quita el fondo si es uniforme
// y calcula el color dominante y el recuadro que ocupa la prenda.

export function procesarFoto(fuente, { quitarFondo = true, max = 512 } = {}) {
  const escala = Math.min(1, max / Math.max(fuente.width, fuente.height));
  const w = Math.max(1, Math.round(fuente.width * escala));
  const h = Math.max(1, Math.round(fuente.height * escala));
  const lienzo = document.createElement('canvas');
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(fuente, 0, 0, w, h);
  const imagen = ctx.getImageData(0, 0, w, h);
  if (quitarFondo) {
    // Copia desenfocada para comparar colores sin que el grano de la foto corte el relleno
    const suave = document.createElement('canvas');
    suave.width = w;
    suave.height = h;
    const sctx = suave.getContext('2d', { willReadFrequently: true });
    sctx.filter = 'blur(1px)';
    sctx.drawImage(lienzo, 0, 0);
    borrarFondo(imagen.data, sctx.getImageData(0, 0, w, h).data, w, h);
  }
  ctx.putImageData(imagen, 0, 0);
  return { canvas: lienzo, ...analizar(imagen.data, w, h) };
}

// Relleno desde los bordes: avanza mientras el color cambie poco respecto al píxel vecino
// (sigue degradados y viñeteo) y no se aleje demasiado del fondo medio. Así se para en el
// contorno de la prenda aunque tenga partes de un color parecido al fondo.
function borrarFondo(d, s, w, h) {
  const borde = [];
  for (let x = 0; x < w; x++) borde.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) borde.push(y * w, y * w + w - 1);

  let r = 0, g = 0, b = 0;
  for (const p of borde) { r += d[p * 4]; g += d[p * 4 + 1]; b += d[p * 4 + 2]; }
  r /= borde.length; g /= borde.length; b /= borde.length;

  let dispersion = 0;
  for (const p of borde) dispersion += Math.abs(d[p * 4] - r) + Math.abs(d[p * 4 + 1] - g) + Math.abs(d[p * 4 + 2] - b);
  if (dispersion / borde.length > 60) return; // fondo no uniforme: se deja la foto tal cual

  const LEJOS = 110; // diferencia máxima con el fondo medio
  const SALTO = 6; // diferencia máxima entre píxeles vecinos (en la copia suave)
  const fondo = new Uint8Array(w * h);
  const pila = [];
  const dif = (i, j) => Math.abs(s[i] - s[j]) + Math.abs(s[i + 1] - s[j + 1]) + Math.abs(s[i + 2] - s[j + 2]);
  const lejos = (i) => Math.abs(s[i] - r) + Math.abs(s[i + 1] - g) + Math.abs(s[i + 2] - b);
  const marcar = (p) => {
    fondo[p] = 1;
    d[p * 4 + 3] = 0;
    pila.push(p);
  };
  for (const p of borde) if (!fondo[p] && (d[p * 4 + 3] < 20 || lejos(p * 4) < 75)) marcar(p);
  const probar = (p, desde) => {
    if (fondo[p]) return;
    const i = p * 4;
    if (d[i + 3] < 20 || (dif(i, desde * 4) < SALTO && lejos(i) < LEJOS)) marcar(p);
  };
  while (pila.length) {
    const p = pila.pop();
    const x = p % w;
    if (x > 0) probar(p - 1, p);
    if (x < w - 1) probar(p + 1, p);
    if (p >= w) probar(p - w, p);
    if (p < w * (h - 1)) probar(p + w, p);
  }
}

function analizar(d, w, h) {
  const cuenta = new Uint32Array(4096);
  const suma = new Float64Array(4096 * 3);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) continue;
      const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
      cuenta[k]++;
      suma[k * 3] += d[i]; suma[k * 3 + 1] += d[i + 1]; suma[k * 3 + 2] += d[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { color: '#777777', bbox: { x: 0, y: 0, w, h } };
  let mejor = 0;
  for (let k = 1; k < 4096; k++) if (cuenta[k] > cuenta[mejor]) mejor = k;
  const n = cuenta[mejor];
  const hex = (v) => Math.round(v / n).toString(16).padStart(2, '0');
  return {
    color: `#${hex(suma[mejor * 3])}${hex(suma[mejor * 3 + 1])}${hex(suma[mejor * 3 + 2])}`,
    bbox: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
  };
}
