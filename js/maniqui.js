// Escena 3D. El maniquí y las prendas se generan en Blender (blender/generar_maniqui.py)
// y llegan en un solo GLB: un esqueleto, el cuerpo y una malla por tipo de prenda.
// Aquí solo se elige qué prenda se ve, se le pone la foto como textura y se ocultan
// las zonas del cuerpo que quedan debajo.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { montarPlato } from './plato.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const URL_MODELO = new URL('../modelos/maniqui.glb', import.meta.url).href;
const sub = (b, x0, y0, x1, y1) => ({ x: b.x + b.w * x0, y: b.y + b.h * y0, w: b.w * (x1 - x0), h: b.h * (y1 - y0) });

// Regiones del cuerpo (atributo "_region" del GLB) que tapa cada prenda
const REGIONES = {
  camiseta: [1, 2], polo: [1, 2], camisa: [1, 2, 3, 4], sudadera: [1, 2, 3, 4], jersey: [1, 2, 3, 4],
  pantalon: [5, 6, 7, 8, 9], corto: [5, 6], falda: [],
  zapatillas: [10, 11], zapatos: [10], botas: [9, 10, 11],
};
const MANGA_LARGA = ['sudadera', 'jersey', 'camisa'];
// Regiones del cuerpo de cada zona (ver region() en blender/generar_maniqui.py)
const SILUETA_ZONA = { torso: [1, 2, 3, 4], piernas: [5, 6, 7, 8, 9], pies: [10, 11] };
const PLANTILLA_RESALTE = { torso: 'sudadera', piernas: 'pantalon', pies: 'botas' };
// Piezas fijas del personaje (MPFB): siempre visibles
const EXTRAS = {
  Ojos: { color: 0x221d1a, roughness: 0.15 },
  Interior: { color: 0x2e302d, roughness: 0.9 },
};

/* ---------- Texturas: foto delante (u 0-0.5), espalda (0.5-0.75), mangas (0.75-1) ---------- */
function lienzo(color, w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 300; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1);
  }
  return { c, ctx };
}

function canale(ctx, x, y, w, h, vertical) {
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  if (vertical) for (let i = x; i < x + w; i += 6) ctx.fillRect(i, y, 2, h);
  else for (let j = y; j < y + h; j += 6) ctx.fillRect(x, j, w, 2);
}

function tapeta(ctx, W, H) {
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.fillRect(W * 0.5 - 2, H * 0.1, 4, H * 0.9);
  ctx.fillStyle = '#ece8dd';
  for (let y = H * 0.2; y < H; y += H * 0.12) {
    ctx.beginPath();
    ctx.arc(W * 0.5 + 7, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Quita restos del fondo de la foto: si la prenda es oscura o de color, los píxeles casi blancos y
// grises (fondo que no se borró) se vuelven transparentes, y el borde se come 2 px para
// eliminar el halo del recorte. Lo transparente se rellena con el color de la prenda.
function limpiarBordes(img, color) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const datos = ctx.getImageData(0, 0, c.width, c.height);
  const d = datos.data;
  const base = new THREE.Color(color);
  const prendaClara = (base.r + base.g + base.b) / 3 > 0.7;
  const w = c.width, h = c.height;
  // Solo los claros que tocan lo ya transparente (restos de fondo), no los detalles
  // claros dentro de la prenda (cordones, rayas, botones)
  const claro = (k) => {
    const i = k * 4;
    const max = Math.max(d[i], d[i + 1], d[i + 2]);
    const min = Math.min(d[i], d[i + 1], d[i + 2]);
    return d[i + 3] > 0 && min > 185 && max - min < 28;
  };
  if (!prendaClara) {
    const pila = [];
    for (let k = 0; k < w * h; k++) if (d[k * 4 + 3] === 0) pila.push(k);
    while (pila.length) {
      const k = pila.pop();
      const x = k % w;
      for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
        if (n >= 0 && n < w * h && claro(n)) {
          d[n * 4 + 3] = 0;
          pila.push(n);
        }
      }
    }
  }
  for (let pasada = 0; pasada < 2; pasada++) {
    const alfa = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) alfa[k] = d[k * 4 + 3];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (alfa[k] && (!alfa[k - 1] || !alfa[k + 1] || !alfa[k - w] || !alfa[k + w])) d[k * 4 + 3] = 0;
      }
    }
  }
  ctx.putImageData(datos, 0, 0);
  return c;
}

function materialPrenda(p, img) {
  const W = 1024, H = 512;
  const { c, ctx } = lienzo(p.color, W, H);
  // Se recorta el borde de la foto: los costados de la prenda estiran la columna del borde,
  // y si es el contorno claro de la foto salen franjas blancas
  const recorte = p.zona === 'torso' ? sub(p.bbox, 0.2, p.tipo === 'sudadera' ? 0.08 : 0, 0.8, 1) : sub(p.bbox, 0.07, 0.02, 0.93, 0.98);
  if (recorte.w > 2 && recorte.h > 2) ctx.drawImage(limpiarBordes(img, p.color), recorte.x, recorte.y, recorte.w, recorte.h, 0, 0, W / 2, H);
  if (p.tipo === 'camisa' || p.tipo === 'polo') tapeta(ctx, W / 2, H);
  if (p.tipo === 'sudadera' || p.tipo === 'jersey') canale(ctx, 0, H * 0.92, W * 0.75, H * 0.08, true);
  if (p.tipo === 'falda') canale(ctx, 0, 0, W * 0.75, 20, true);
  if (MANGA_LARGA.includes(p.tipo)) canale(ctx, W - 26, 0, 26, H, false);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false; // UV de glTF
  map.anisotropy = 8;
  const cuero = p.tipo === 'zapatos' || p.tipo === 'botas';
  // Tela: casi sin brillo especular (las franjas blancas eran reflejos rasantes del contraluz)
  // y un poco de «sheen», el brillo suave de las fibras en los bordes
  return new THREE.MeshPhysicalMaterial({
    map, side: THREE.FrontSide, // el revés lo pinta una copia lisa (ver interiorDe)
    roughness: cuero ? 0.55 : 0.92,
    specularIntensity: cuero ? 0.5 : 0.15,
    sheen: cuero ? 0 : 0.2, sheenRoughness: 0.9, sheenColor: new THREE.Color(p.color), // sin halo claro en los costados
  });
}

/* ---------- Pelo por capas (shell texturing) y cejas ---------- */
const cargador = new THREE.TextureLoader();
const recurso = (nombre) => new URL(`../modelos/${nombre}`, import.meta.url).href;
const CAPAS_PELO = 16;
const LARGO_PELO = 0.011; // 11 mm: corte corto tipo militar
const COLOR_PELO = new THREE.Color(0x2b2119);

function texturaPelo() {
  const t = cargador.load(recurso('pelo.png'));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  t.flipY = false;
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Cada capa es la misma malla un poco más hacia fuera; descarta los pelos más bajos que su altura
function materialCapaPelo(altura, map) {
  const mat = new THREE.MeshStandardMaterial({ map, color: COLOR_PELO.clone().multiplyScalar(0.6 + 0.7 * altura), roughness: 0.75 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAltura = { value: altura };
    shader.uniforms.uLargo = { value: LARGO_PELO };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uAltura;\nuniform float uLargo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(objectNormal) * uAltura * uLargo;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAltura;')
      .replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (uAltura > 0.0 && texture2D(map, vMapUv).r < uAltura) discard;');
  };
  return mat;
}

function crearPelo(malla) {
  const map = texturaPelo();
  malla.material = materialCapaPelo(0, map);
  for (let i = 1; i <= CAPAS_PELO; i++) {
    const capa = new THREE.SkinnedMesh(malla.geometry, materialCapaPelo(i / CAPAS_PELO, map));
    malla.parent.add(capa);
    capa.position.copy(malla.position);
    capa.quaternion.copy(malla.quaternion);
    capa.scale.copy(malla.scale);
    capa.bind(malla.skeleton, malla.bindMatrix);
    capa.frustumCulled = false;
    capa.receiveShadow = true;
  }
}


// Material del cuerpo que descarta los fragmentos de las regiones ocultas
// Maniquí fantasma («ghost mannequin», como en las fotos de producto de moda): el cuerpo no se
// ve; solo queda su silueta translúcida con un contorno cálido, y la ropa manda.
// Con soloProfundidad no pinta color: es la pasada previa que deja en el búfer de profundidad solo
// la superficie más cercana, para que el cuerpo translúcido no deje ver lo de dentro (boca, ojos…).
function materialCuerpo(uOcultas, soloProfundidad = false) {
  const mat = soloProfundidad
    ? new THREE.MeshBasicMaterial({ colorWrite: false })
    : new THREE.MeshStandardMaterial({ color: 0x7d7364, roughness: 0.5, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    if (!soloProfundidad) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float contorno = pow(1.0 - abs(dot(normalize(-vViewPosition), normal)), 2.5);
      diffuseColor.a = 0.06 + 0.55 * contorno;
      outgoingLight += vec3(1.0, 0.6, 0.42) * contorno * 0.35;
      #include <opaque_fragment>`);
    shader.uniforms.uOcultas = uOcultas;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float region;\nvarying float vRegion;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = region;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform int uOcultas;\nvarying float vRegion;')
      .replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (((uOcultas >> int(vRegion + 0.5)) & 1) != 0) discard;');
  };
  return mat;
}

/* ---------- Escena ---------- */
export function crearManiqui(contenedor) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.className = 'visor__lienzo';
  contenedor.prepend(renderer.domElement);

  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  const controles = new OrbitControls(camara, renderer.domElement);
  controles.enablePan = false;
  controles.enableDamping = true;
  controles.zoomToCursor = true; // acercar hacia donde apunta el ratón (p. ej. la cara)
  controles.minDistance = 1.2;
  controles.maxDistance = 5;
  controles.minPolarAngle = 0.5;
  controles.maxPolarAngle = 1.75;
  controles.enabled = false; // quieto en la mesa; solo gira en la vista a pantalla completa

  // Vista libre: activa o desactiva el giro y, al salir, vuelve al encuadre de siempre
  function libre(si) {
    controles.enabled = si;
    resetVista();
  }

  // En la mesa el maniquí se ve más lejos y entero; en la vista amplia, el encuadre cercano
  function resetVista() {
    if (controles.enabled) camara.position.set(0.55, 1.18, 3.55);
    else camara.position.set(0.7, 1.2, 4.6);
    controles.target.set(0, 0.86, 0);
    controles.update();
  }
  resetVista();

  // Plató: ciclorama con rejilla técnica, tarima y luces (js/plato.js). ?plato=liso|telon|arcos|suelo|registro|papel|cielo|cruces para comparar.
  const plato = new URLSearchParams(location.search).get('plato') || 'liso';
  const oscuro = montarPlato(escena, plato);
  contenedor.classList.toggle('visor--oscuro', oscuro);
  contenedor.dataset.plato = plato;

  const aviso = document.createElement('p');
  aviso.className = 'visor__estado';
  aviso.textContent = 'Cargando maniquí…';
  contenedor.append(aviso);

  /* ---------- Modelo ---------- */
  const uOcultas = { value: 0 };
  const porTipo = {}; // tipo -> mallas de esa prenda
  const resaltes = {}; // zona -> mallas verdes
  const puestas = { torso: null, piernas: null, pies: null }; // zona -> { tipo, mats }
  let mixer = null;

  function preparar(gltf) {
    const raiz = gltf.scene;
    let cuerpo = null;
    raiz.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      if (o.name === 'Cuerpo') {
        const g = o.geometry;
        const clave = Object.keys(g.attributes).find((k) => /region/i.test(k));
        g.setAttribute('region', clave ? g.attributes[clave] : new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
        o.material = materialCuerpo(uOcultas);
        o.castShadow = false;
        cuerpo = o;
      } else if (o.name === 'Pelo' || o.name === 'Ojos' || o.name === 'Interior') {
        o.visible = false; // el maniquí fantasma no tiene cara, pelo ni ropa interior
      } else if (o.name.startsWith('prenda_')) {
        const tipo = o.name.split('_')[1];
        (porTipo[tipo] ??= []).push(o);
        o.visible = false;
      }
    });
    // Pasada de profundidad del cuerpo: solo se ve su capa exterior, nunca el interior de la boca
    if (cuerpo?.isSkinnedMesh) {
      const pre = new THREE.SkinnedMesh(cuerpo.geometry, materialCuerpo(uOcultas, true));
      cuerpo.parent.add(pre);
      pre.position.copy(cuerpo.position);
      pre.quaternion.copy(cuerpo.quaternion);
      pre.scale.copy(cuerpo.scale);
      pre.bind(cuerpo.skeleton, cuerpo.bindMatrix);
      pre.frustumCulled = false;
      pre.renderOrder = -1;
    }
    raiz.position.y = 0.04; // de pie sobre la tarima
    escena.add(raiz);

    const brillo = new THREE.MeshBasicMaterial({
      color: 0x8fdca4, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    });
    for (const [zona, tipo] of Object.entries(PLANTILLA_RESALTE)) {
      resaltes[zona] = (porTipo[tipo] ?? []).filter((m) => m.isSkinnedMesh).map((m) => {
        const r = new THREE.SkinnedMesh(m.geometry, brillo);
        m.parent.add(r);
        r.position.copy(m.position);
        r.quaternion.copy(m.quaternion);
        r.scale.copy(m.scale);
        r.bind(m.skeleton, m.bindMatrix);
        r.frustumCulled = false;
        r.visible = false;
        return r;
      });
    }

    mixer = new THREE.AnimationMixer(raiz);
    const clip = gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations[0];
    if (clip) mixer.clipAction(clip).play();
  }

  function actualizarOcultas() {
    let mascara = 1; // región 0 (cabeza, cuello y manos) siempre oculta: maniquí fantasma, solo la ropa
    // Con el maniquí fantasma, una zona con prenda oculta toda su silueta (no solo lo que tapa):
    // así nunca asoma el contorno claro por los huecos de la tela
    for (const [zona, puesta] of Object.entries(puestas)) {
      if (puesta) for (const r of SILUETA_ZONA[zona]) mascara |= 1 << r;
    }
    uOcultas.value = mascara;
  }

  function quitarYa(zona) {
    const puesta = puestas[zona];
    if (!puesta) return;
    for (const m of porTipo[puesta.tipo] ?? []) {
      m.visible = false;
      if (m.userData.interior) m.userData.interior.visible = false;
    }
    for (const mat of puesta.mats) {
      mat.map?.dispose();
      mat.dispose();
    }
    puestas[zona] = null;
    actualizarOcultas();
  }

  // Copia de la malla que comparte geometría y esqueleto y solo pinta las caras de dentro
  function interiorDe(m) {
    if (!m.userData.interior) {
      const r = new THREE.SkinnedMesh(m.geometry, m.material);
      m.parent.add(r);
      r.position.copy(m.position);
      r.quaternion.copy(m.quaternion);
      r.scale.copy(m.scale);
      r.bind(m.skeleton, m.bindMatrix);
      r.frustumCulled = false;
      r.receiveShadow = true;
      m.userData.interior = r;
    }
    return m.userData.interior;
  }

  function equiparYa(zona, prenda, img) {
    quitarYa(zona);
    const mallas = porTipo[prenda.tipo];
    if (!mallas) return console.warn(`El modelo no tiene la prenda «${prenda.tipo}»`);
    const tela = materialPrenda(prenda, img);
    const suela = new THREE.MeshStandardMaterial({ color: prenda.tipo === 'zapatillas' ? 0xe9e6df : 0x1c1a18, roughness: 0.9 });
    // Revés de la tela: liso y algo más oscuro, sin el estampado de la foto (se ve por el cuello y las mangas)
    const reves = new THREE.MeshStandardMaterial({
      color: new THREE.Color(prenda.color).multiplyScalar(0.55), roughness: 1, side: THREE.BackSide,
    });
    for (const m of mallas) {
      const esSuela = m.name.includes('suela');
      m.material = esSuela ? suela : tela;
      m.visible = true;
      if (!esSuela) {
        const interior = interiorDe(m);
        interior.material = reves;
        interior.visible = true;
      }
    }
    puestas[zona] = { tipo: prenda.tipo, mats: [tela, suela, reves], ancla: anclaDe(zona, mallas) };
    actualizarOcultas();
  }

  // Punto de la prenda donde se clava su etiqueta numerada (en la cara frontal, algo descentrado)
  const DESVIO = { torso: [0.2, 0.12], piernas: [-0.22, -0.05], pies: [0.32, 0.1] };
  function anclaDe(zona, mallas) {
    const caja = new THREE.Box3();
    mallas.filter((m) => !m.name.includes('suela')).forEach((m) => caja.expandByObject(m));
    if (caja.isEmpty()) return null;
    const centro = caja.getCenter(new THREE.Vector3());
    const tam = caja.getSize(new THREE.Vector3());
    const [dx, dy] = DESVIO[zona];
    return new THREE.Vector3(centro.x + tam.x * dx, centro.y + tam.y * dy, caja.max.z - tam.z * 0.12);
  }

  // Posición en pantalla (px del visor) de cada etiqueta; «frente» baja cuando la cámara está detrás
  const proyectado = new THREE.Vector3();
  function anclas() {
    const { clientWidth: w, clientHeight: h } = contenedor;
    const salida = {};
    for (const [zona, puesta] of Object.entries(puestas)) {
      if (!puesta?.ancla) continue;
      proyectado.copy(puesta.ancla).project(camara);
      const frente = Math.max(0, Math.min(1, (camara.position.z - controles.target.z) / camara.position.distanceTo(controles.target) + 0.35));
      salida[zona] = { x: (proyectado.x * 0.5 + 0.5) * w, y: (-proyectado.y * 0.5 + 0.5) * h, frente };
    }
    return salida;
  }

  const cargado = new GLTFLoader().loadAsync(URL_MODELO).then(
    (gltf) => {
      preparar(gltf);
      aviso.remove();
    },
    (error) => {
      aviso.textContent = 'No se ha podido cargar el maniquí.';
      throw error;
    },
  );

  // Las órdenes esperan a que el modelo esté listo y se ejecutan en orden
  let cola = cargado;
  const encolar = (fn) => (cola = cola.then(fn).catch((e) => console.error(e)));

  function resaltar(zona) {
    for (const [z, mallas] of Object.entries(resaltes)) mallas.forEach((m) => (m.visible = z === zona));
  }

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = contenedor;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
  }).observe(contenedor);

  const reloj = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    mixer?.update(reloj.getDelta());
    controles.update();
    renderer.render(escena, camara);
  });

  return {
    equipar: (zona, prenda, img) => encolar(() => equiparYa(zona, prenda, img)),
    quitar: (zona) => encolar(() => quitarYa(zona)),
    resaltar,
    resetVista,
    libre,
    anclas,
  };
}
