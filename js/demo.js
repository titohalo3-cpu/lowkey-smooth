// Prendas de ejemplo dibujadas como si fueran fotos sobre fondo claro.
const T = 400;
const espejo = (pts) => pts.map(([x, y]) => [T - x, y]);

function base() {
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f3ef';
  x.fillRect(0, 0, T, T);
  x.lineJoin = x.lineCap = 'round';
  return { c, x };
}

function forma(x, pts, relleno, trazo = 'rgba(0,0,0,.35)') {
  x.beginPath();
  pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.closePath();
  x.fillStyle = relleno;
  x.fill();
  x.strokeStyle = trazo;
  x.lineWidth = 3;
  x.stroke();
}

function linea(x, a, b, color, ancho = 3, guion = []) {
  x.beginPath();
  x.setLineDash(guion);
  x.moveTo(...a);
  x.lineTo(...b);
  x.strokeStyle = color;
  x.lineWidth = ancho;
  x.stroke();
  x.setLineDash([]);
}

const DIBUJOS = {
  sudadera(x, col, osc) {
    const manga = [[130, 110], [95, 125], [55, 330], [95, 342], [135, 190]];
    forma(x, manga, col); forma(x, espejo(manga), col);
    forma(x, [[130, 110], [270, 110], [275, 360], [125, 360]], col);
    x.beginPath(); x.ellipse(200, 108, 62, 38, 0, 0, Math.PI * 2); x.fillStyle = osc; x.fill();
    forma(x, [[155, 270], [245, 270], [262, 335], [138, 335]], osc);
    forma(x, [[125, 340], [275, 340], [275, 362], [125, 362]], osc);
    linea(x, [186, 125], [182, 195], '#e9e5da'); linea(x, [214, 125], [218, 195], '#e9e5da');
  },
  camiseta(x, col, osc) {
    const manga = [[140, 95], [85, 130], [105, 192], [145, 168]];
    forma(x, manga, col); forma(x, espejo(manga), col);
    forma(x, [[140, 95], [260, 95], [268, 355], [132, 355]], col);
    x.beginPath(); x.ellipse(200, 98, 34, 15, 0, 0, Math.PI * 2); x.fillStyle = osc; x.fill();
    x.fillStyle = '#c9a54a'; x.fillRect(133, 205, 134, 26);
  },
  camisa(x, col, osc) {
    const manga = [[140, 95], [100, 110], [70, 340], [106, 348], [146, 182]];
    forma(x, manga, col); forma(x, espejo(manga), col);
    forma(x, [[140, 95], [260, 95], [266, 360], [134, 360]], col);
    forma(x, [[200, 118], [160, 92], [176, 140]], osc); forma(x, [[200, 118], [240, 92], [224, 140]], osc);
    linea(x, [200, 118], [200, 360], osc, 2);
    x.fillStyle = '#f2efe6';
    for (let y = 150; y < 350; y += 40) { x.beginPath(); x.arc(206, y, 4, 0, Math.PI * 2); x.fill(); }
  },
  pantalon(x, col, osc) {
    forma(x, [[125, 60], [275, 60], [275, 92], [125, 92]], col);
    forma(x, [[125, 92], [200, 92], [196, 130], [190, 375], [130, 375]], col);
    forma(x, [[275, 92], [200, 92], [204, 130], [210, 375], [270, 375]], col);
    linea(x, [160, 100], [158, 370], '#c98b3a', 2, [6, 5]); linea(x, [240, 100], [242, 370], '#c98b3a', 2, [6, 5]);
    linea(x, [125, 76], [275, 76], osc, 2);
  },
  falda(x, col, osc) {
    forma(x, [[150, 80], [250, 80], [305, 310], [95, 310]], col);
    forma(x, [[148, 70], [252, 70], [252, 92], [148, 92]], osc);
    linea(x, [178, 95], [160, 308], osc, 2); linea(x, [200, 95], [200, 308], osc, 2); linea(x, [222, 95], [240, 308], osc, 2);
  },
  zapatillas(x, col, osc) {
    forma(x, [[70, 272], [80, 200], [150, 175], [205, 190], [262, 232], [342, 250], [352, 272]], col);
    forma(x, [[60, 270], [360, 270], [360, 300], [60, 300]], '#3a3a3a');
    linea(x, [170, 200], [230, 215], osc, 6); linea(x, [175, 190], [235, 205], osc, 2);
    linea(x, [120, 255], [290, 255], '#6d8f8a', 5);
  },
  botas(x, col, osc) {
    forma(x, [[100, 80], [190, 80], [195, 235], [318, 262], [335, 296], [90, 296]], col);
    forma(x, [[86, 294], [340, 294], [340, 318], [86, 318]], '#1d1a17');
    for (let y = 110; y < 230; y += 24) linea(x, [150, y], [188, y + 8], osc, 3);
  },
};

function oscurecer(hex, f = 0.65) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.round(v * f).toString(16).padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

const LISTA = [
  { nombre: 'Sudadera oliva', zona: 'torso', tipo: 'sudadera', color: '#4f5b35' },
  { nombre: 'Camiseta negra', zona: 'torso', tipo: 'camiseta', color: '#232323' },
  { nombre: 'Camisa celeste', zona: 'torso', tipo: 'camisa', color: '#8fb3d9' },
  { nombre: 'Vaqueros', zona: 'piernas', tipo: 'pantalon', color: '#2c4a72' },
  { nombre: 'Falda granate', zona: 'piernas', tipo: 'falda', color: '#6b2430' },
  { nombre: 'Zapatillas', zona: 'pies', tipo: 'zapatillas', color: '#cfccc4' },
  { nombre: 'Botas marrones', zona: 'pies', tipo: 'botas', color: '#5a3b22' },
];

export function prendasDemo() {
  return LISTA.map((p) => {
    const { c, x } = base();
    DIBUJOS[p.tipo](x, p.color, oscurecer(p.color));
    return { ...p, lienzo: c };
  });
}
