// Plató 3D: fondo continuo (ciclorama) con rejilla técnica, tarima y luces de estudio.
// Mezcla el papel del editorial de moda con la rejilla de plano de un visor técnico.
import * as THREE from 'three';
import { ESCENARIOS } from './escenarios.js';

const VARIANTES = {
  // Papel beige con rejilla de tinta muy fina
  papel: { arriba: 0xcfc4b0, abajo: 0xe6dece, suelo: 0xddd3c1, linea: 'rgba(48,36,20,0.16)', cruz: 'rgba(48,36,20,0.38)', lineas: true },
  // Cielo de estudio frío (de azul pizarra a casi blanco) con rejilla blanca
  cielo: { arriba: 0x8796ab, abajo: 0xe8ecf0, suelo: 0xdfe3e8, linea: 'rgba(255,255,255,0.42)', cruz: 'rgba(255,255,255,0.85)', lineas: true },
  // Papel beige solo con cruces de registro, sin líneas
  cruces: { arriba: 0xcfc4b0, abajo: 0xe6dece, suelo: 0xddd3c1, linea: 'rgba(0,0,0,0)', cruz: 'rgba(48,36,20,0.42)', lineas: false },
  // Híbrido: cruces de registro en la pared y rejilla solo en el suelo (la perspectiva la hace legible)
  // Solo el suelo lleva rejilla (da perspectiva); la pared queda de papel limpio
  suelo: { arriba: 0xcfc4b0, abajo: 0xe6dece, suelo: 0xddd3c1, linea: 'rgba(48,36,20,0.3)', cruz: 'rgba(0,0,0,0)', lineas: false, sueloConLineas: true },
  registro: { arriba: 0xcfc4b0, abajo: 0xe6dece, suelo: 0xddd3c1, linea: 'rgba(48,36,20,0.3)', cruz: 'rgba(48,36,20,0.42)', lineas: false, sueloConLineas: true },
};

// Textura de 1 m × 1 m: grano de papel, líneas cada 50 cm y una cruz en cada metro
function texturaRejilla(v) {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 240 + Math.random() * 15;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (v.lineas) {
    g.strokeStyle = v.linea;
    g.lineWidth = 2;
    for (const p of [0, N / 2]) {
      g.beginPath(); g.moveTo(p + 1, 0); g.lineTo(p + 1, N); g.stroke();
      g.beginPath(); g.moveTo(0, p + 1); g.lineTo(N, p + 1); g.stroke();
    }
  }
  g.strokeStyle = v.cruz;
  g.lineWidth = 3;
  const brazo = 22;
  for (const [x, y] of [[0, 0], [N, 0], [0, N], [N, N]]) {
    g.beginPath(); g.moveTo(x - brazo, y); g.lineTo(x + brazo, y); g.stroke();
    g.beginPath(); g.moveTo(x, y - brazo); g.lineTo(x, y + brazo); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Suelo que sube en curva hasta la pared, con UV en metros (la rejilla sigue la curva)
function ciclorama(v, ancho = 16, frente = 6, radio = 2.2, alto = 7, fondoZ = -2.2) {
  const perfil = [];
  for (let i = 0; i <= 16; i++) perfil.push([frente - (frente - fondoZ) * (i / 16), 0]);
  for (let i = 1; i <= 24; i++) {
    const a = (Math.PI / 2) * (i / 24);
    perfil.push([fondoZ - radio * Math.sin(a), radio * (1 - Math.cos(a))]);
  }
  for (let i = 1; i <= 12; i++) perfil.push([fondoZ - radio, radio + (alto - radio) * (i / 12)]);

  const columnas = 32;
  const pos = [], uv = [], col = [], indices = [];
  const cArriba = new THREE.Color(v.arriba), cAbajo = new THREE.Color(v.abajo), cSuelo = new THREE.Color(v.suelo);
  const tmp = new THREE.Color();
  let recorrido = 0;
  perfil.forEach(([z, y], f) => {
    if (f) recorrido += Math.hypot(z - perfil[f - 1][0], y - perfil[f - 1][1]);
    // Degradado: suelo → pie de la pared → arriba
    if (y === 0) tmp.copy(cSuelo).lerp(cAbajo, Math.max(0, Math.min(1, (2 - z) / 4)));
    else tmp.copy(cAbajo).lerp(cArriba, Math.min(1, y / 3.2));
    for (let c = 0; c <= columnas; c++) {
      const x = -ancho / 2 + (ancho * c) / columnas;
      pos.push(x, y, z);
      uv.push(x + 0.5, recorrido - frente); // el origen de la rejilla cae a los pies del maniquí
      col.push(tmp.r, tmp.g, tmp.b);
    }
  });
  for (let f = 0; f < perfil.length - 1; f++) {
    for (let c = 0; c < columnas; c++) {
      const a = f * (columnas + 1) + c, b = a + columnas + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const tramosSuelo = 16 * columnas * 6;
  geo.addGroup(0, tramosSuelo, 0);
  geo.addGroup(tramosSuelo, indices.length - tramosSuelo, 1);
  const material = (opciones) => new THREE.MeshStandardMaterial({
    map: texturaRejilla(opciones), vertexColors: true, roughness: 1, side: THREE.DoubleSide,
  });
  const pared = material(v);
  const suelo = v.sueloConLineas ? material({ ...v, lineas: true }) : pared;
  const malla = new THREE.Mesh(geo, [suelo, pared]);
  malla.receiveShadow = true;
  return malla;
}

// Devuelve true si el plató es oscuro (los textos del visor pasan a claros)
export function montarPlato(escena, nombre = 'suelo') {
  if (ESCENARIOS[nombre]) return ESCENARIOS[nombre](escena);
  const v = VARIANTES[nombre] || VARIANTES.suelo;
  const fondo = new THREE.Color(v.arriba);
  escena.background = fondo;
  escena.fog = new THREE.Fog(fondo, 8, 18);

  escena.add(new THREE.HemisphereLight(0xfff8ec, 0x8a7d66, 1.1));
  const sol = new THREE.DirectionalLight(0xfff1df, 2.3);
  sol.position.set(2.2, 4.2, 3.2);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { near: 1, far: 12, left: -2.5, right: 2.5, top: 3, bottom: -1 });
  sol.shadow.normalBias = 0.02;
  sol.shadow.radius = 6;
  const relleno = new THREE.DirectionalLight(0xe9e4da, 0.8);
  relleno.position.set(-2.5, 1.6, 2.5);
  const contra = new THREE.DirectionalLight(0xfff0de, 0.8); // separa la silueta del fondo
  contra.position.set(-2.5, 3, -3);
  const cenital = new THREE.SpotLight(0xfff6e8, 22, 10, 0.6, 0.9, 1.4); // halo de luz sobre el fondo
  cenital.position.set(0, 5.5, 1);
  cenital.target.position.set(0, 0, -1.2);
  escena.add(sol, relleno, contra, cenital, cenital.target);

  // Tarima clara con un filo fino, como la marca de posición de un plató
  const tarima = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.62, 0.035, 96),
    new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: 0.7 }),
  );
  tarima.position.y = 0.0175;
  tarima.castShadow = tarima.receiveShadow = true;
  const filo = new THREE.Mesh(
    new THREE.RingGeometry(0.66, 0.665, 128),
    new THREE.MeshBasicMaterial({ color: 0x1c5d8c, transparent: true, opacity: 0.55 }),
  );
  filo.rotation.x = -Math.PI / 2;
  filo.position.y = 0.002;
  escena.add(ciclorama(v), tarima, filo);
}
