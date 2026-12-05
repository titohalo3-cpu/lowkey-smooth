// Escenarios con volumen para el visor (alternativa al ciclorama liso de plato.js).
// Cada uno monta fondo, suelo, tarima y luces, y devuelve true si es oscuro (textos del visor en claro).
import * as THREE from 'three';

function luces(escena, { cielo, suelo, clave = 0xfff1df, fuerza = 2.3 }) {
  escena.add(new THREE.HemisphereLight(cielo, suelo, 1));
  const sol = new THREE.DirectionalLight(clave, fuerza);
  sol.position.set(2.2, 4.2, 3.2);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { near: 1, far: 14, left: -4, right: 4, top: 5, bottom: -1 });
  sol.shadow.normalBias = 0.02;
  const relleno = new THREE.DirectionalLight(0xe9e4da, 0.7);
  relleno.position.set(-2.5, 1.6, 2.5);
  escena.add(sol, relleno);
}

function tarima(color) {
  const t = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.62, 0.035, 96),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
  );
  t.position.y = 0.0175;
  t.castShadow = t.receiveShadow = true;
  return t;
}

function sueloPlano(color, roughness = 0.55) {
  const s = new THREE.Mesh(new THREE.CircleGeometry(12, 96), new THREE.MeshStandardMaterial({ color, roughness }));
  s.rotation.x = -Math.PI / 2;
  s.receiveShadow = true;
  return s;
}

// Telón: tela pesada con pliegues que caen hasta el suelo, como la trastienda de un desfile
function telon(escena) {
  const fondo = new THREE.Color(0x1b2a33);
  escena.background = fondo;
  escena.fog = new THREE.Fog(fondo, 6, 14);
  luces(escena, { cielo: 0xdfe6ea, suelo: 0x2a2620 });

  const ancho = 14, alto = 7;
  const geo = new THREE.PlaneGeometry(ancho, alto, 700, 24);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const caida = 1 + 0.35 * (1 - (y + alto / 2) / alto); // los pliegues se abren al bajar
    const z = caida * (0.11 * Math.sin(x * 6.2) + 0.045 * Math.sin(x * 15.3 + 1.2) + 0.02 * Math.sin(x * 31 + y * 0.6));
    p.setZ(i, z);
  }
  geo.computeVertexNormals();
  const tela = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
    color: 0x1f4a63, roughness: 0.85, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0x7fa9c2),
  }));
  tela.position.set(0, alto / 2 - 0.02, -2.4);
  tela.receiveShadow = true;

  // Foco desde arriba: un círculo de luz sobre la tela y el suelo, detrás del maniquí
  const foco = new THREE.SpotLight(0xfff3e0, 60, 12, 0.36, 0.75, 1.3);
  foco.position.set(0, 6, 1.6);
  foco.target.position.set(0, 1.2, -2.4);
  const contra = new THREE.DirectionalLight(0xbcd2df, 0.9);
  contra.position.set(-2.5, 3, -3);
  escena.add(tela, foco, foco.target, contra, sueloPlano(0x45413b, 0.42), tarima(0xece6da));
  return true;
}

// Arcos: muro de yeso con hornacinas en arco que se iluminan por dentro, como una tienda de piedra
function arcos(escena) {
  const fondo = new THREE.Color(0xcdbfa9);
  escena.background = fondo;
  escena.fog = new THREE.Fog(fondo, 7, 16);
  luces(escena, { cielo: 0xfff6e8, suelo: 0x8a7a63, fuerza: 2 });

  const muro = new THREE.Shape();
  muro.moveTo(-7, 0); muro.lineTo(7, 0); muro.lineTo(7, 6.5); muro.lineTo(-7, 6.5); muro.lineTo(-7, 0);
  const huecos = [-2.4, 0, 2.4];
  for (const cx of huecos) {
    const a = new THREE.Path();
    const r = 0.72, h = 2.5;
    a.moveTo(cx - r, 0.0);
    a.lineTo(cx - r, h);
    a.absarc(cx, h, r, Math.PI, 0, true);
    a.lineTo(cx + r, 0.0);
    a.lineTo(cx - r, 0.0);
    muro.holes.push(a);
  }
  const yeso = new THREE.MeshStandardMaterial({ color: 0xe2d6c4, roughness: 0.92 });
  const geoMuro = new THREE.ExtrudeGeometry(muro, { depth: 0.5, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 48 });
  const m = new THREE.Mesh(geoMuro, yeso);
  m.position.z = -2.9;
  m.castShadow = m.receiveShadow = true;

  // Fondo de cada hornacina, más cálido, con su propia luz
  const fondoHornacina = new THREE.Mesh(new THREE.PlaneGeometry(14, 6.5), new THREE.MeshStandardMaterial({ color: 0xc7a983, roughness: 1 }));
  fondoHornacina.position.set(0, 3.25, -3.6);
  fondoHornacina.receiveShadow = true;
  escena.add(m, fondoHornacina);
  for (const cx of huecos) {
    const luz = new THREE.PointLight(0xffc98a, 6, 2.6, 1.6);
    luz.position.set(cx, 2.6, -3.15);
    escena.add(luz);
  }
  escena.add(sueloPlano(0xd4c6b0, 0.7), tarima(0xf1ebe1));
  return false;
}

// Liso: sin escenario 3D ni sombra en el suelo. El fondo lo pone el CSS del visor; aquí solo las luces
function liso(escena) {
  escena.background = null;
  escena.fog = null;
  luces(escena, { cielo: 0xfff8ec, suelo: 0x8a7d66, fuerza: 2.2 });
  return true; // fondo azul petróleo (CSS): textos en claro
}

export const ESCENARIOS = { liso, telon, arcos };
