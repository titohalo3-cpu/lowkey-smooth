import { ZONAS, NOMBRE_ZONA, TIPOS, ABREV } from './tipos.js';
import * as almacen from './almacen.js';
import * as nube from './nube.js';
import { procesarFoto } from './textura.js';
import { crearManiqui } from './maniqui.js';
import { prendasDemo } from './demo.js';

const CAPACIDAD = 48;
const $ = (s) => document.querySelector(s);

const SILUETAS = {
  torso: '<path d="M8 3 3 6l2 5 3-1v11h8V10l3 1 2-5-5-3c-1 2-2 3-4 3S9 5 8 3Z"/>',
  piernas: '<path d="M6 3h12l1 18h-5l-2-12-2 12H5L6 3Z"/>',
  pies: '<path d="M7 3h5v9l7 3c2 1 2 3 2 4v2H3v-4l3-5 1-9Z"/>',
};

const estado = {
  prendas: [],
  urls: new Map(),
  imagenes: new Map(),
  equipado: {},
  conjuntos: [],
  conjunto: 0,
  filtro: 'todo',
  seleccion: null,
};

let lookAplicado = false; // si lo que lleva puesto viene de un look guardado
const maniqui = crearManiqui($('#visor'));
const porId = (id) => estado.prendas.find((p) => p.id === id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const errorNube = (e) => {
  console.error(e);
  avisar('No se ha podido guardar en la nube');
};
const guardarEquipado = () => almacen.guardarEquipado({ ...estado.equipado }).catch(errorNube);
const aBlob = (canvas) => new Promise((ok) => canvas.toBlob(ok, 'image/png'));

// Pregunta con un diálogo propio (los confirm() nativos se bloquean en algunos navegadores)
function preguntar(texto, aceptar = 'Aceptar') {
  const dlg = $('#dlgPregunta');
  $('#preguntaTexto').textContent = texto;
  $('#preguntaSi').textContent = aceptar;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((ok) => dlg.addEventListener('close', () => ok(dlg.returnValue === 'si'), { once: true }));
}

let temporizadorAviso;
function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.add('is-visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.classList.remove('is-visible'), 1800);
}

async function crearPrenda({ nombre, zona, tipo }, procesada) {
  const prenda = {
    id: crypto.randomUUID(), nombre, zona, tipo,
    color: procesada.color, bbox: procesada.bbox,
    imagen: await aBlob(procesada.canvas), creada: Date.now(),
  };
  await almacen.guardar(prenda);
  estado.prendas.push(prenda);
  estado.urls.set(prenda.id, URL.createObjectURL(prenda.imagen));
  return prenda;
}

async function imagen(p) {
  if (!estado.imagenes.has(p.id)) estado.imagenes.set(p.id, await createImageBitmap(p.imagen));
  return estado.imagenes.get(p.id);
}

/* ---------- Equipar ---------- */
async function equipar(id, { persistir = true, animar = persistir } = {}) {
  const p = porId(id);
  if (!p) return;
  maniqui.equipar(p.zona, p, await imagen(p));
  estado.equipado[p.zona] = id;
  if (persistir) guardarEquipado();
  pintar();
  if (animar) animarEquipado(p.zona);
}

// Rebote en la ranura y destello de la zona en el maniquí
function animarEquipado(zona) {
  document.querySelector(`.ranura[data-zona="${zona}"] .ranura__caja`)?.classList.add('is-nueva');
  maniqui.resaltar(zona);
  setTimeout(() => !arrastre?.activo && maniqui.resaltar(null), 420);
}

function pulso(el, clase, ms = 600) {
  el.classList.remove(clase);
  void el.offsetWidth; // reinicia la animación
  el.classList.add(clase);
  setTimeout(() => el.classList.remove(clase), ms);
}

function quitar(zona) {
  if (!estado.equipado[zona]) return;
  maniqui.quitar(zona);
  delete estado.equipado[zona];
  guardarEquipado();
  pintar();
}

/* ---------- Pintado ---------- */
function pintar() {
  pintarRanuras();
  pintarArmario();
  pintarDetalle();
  pintarLooks();
}

// Looks guardados: miniaturas de las tres prendas, como un maniquí de escaparate en pequeño
function pintarLooks() {
  const lista = estado.conjuntos;
  $('#looks').innerHTML = lista.length
    ? lista.map((c, i) => {
      const fotos = ZONAS.map((z) => {
        const p = porId(c.prendas[z]);
        return p ? `<img src="${estado.urls.get(p.id)}" alt="">` : '<i aria-hidden="true"></i>';
      }).join('');
      const n = ZONAS.filter((z) => porId(c.prendas[z])).length;
      return `<li class="look-item"><button type="button" class="look-fila ${lookAplicado && i === estado.conjunto ? 'is-activo' : ''}" data-indice="${i}" aria-label="Ponerse el look ${esc(c.nombre)}">
        <span class="look-fila__fotos">${fotos}</span>
        <span class="look-fila__texto"><span class="look-fila__nombre">${esc(c.nombre)}</span><span class="look-fila__meta">${n} de 3 prendas</span></span>
      </button>
      <button type="button" class="look-item__borrar" data-borrar="${i}" aria-label="Borrar el look ${esc(c.nombre)}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="m4 4 8 8M12 4l-8 8"/></svg></button></li>`;
    }).join('')
    : '<li class="looks__vacio">Aún no hay looks. Ponte algo y pulsa «Guardar look».</li>';
}

const FALTA = { torso: 'arriba', piernas: 'abajo', pies: 'calzado' };
const ORDEN = { torso: 1, piernas: 2, pies: 3 };

function pintarRanuras() {
  pintarMarcas();
  const faltan = ZONAS.filter((z) => !porId(estado.equipado[z]));
  const chip = $('#estadoEquipo');
  chip.textContent = faltan.length ? `Falta ${faltan.map((z) => FALTA[z]).join(' y ')}` : 'Look completo';
  chip.classList.toggle('is-completo', !faltan.length);
  $('#ranuras').innerHTML = ZONAS.map((zona) => {
    const p = porId(estado.equipado[zona]);
    const foto = p
      ? `<img src="${estado.urls.get(p.id)}" alt="">`
      : `<svg class="ranura__silueta" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">${SILUETAS[zona]}</g></svg>`;
    return `<div class="ranura ${p ? 'is-llena' : ''}" data-zona="${zona}">
      <div class="ranura__caja ${p ? 'is-llena' : ''}" aria-label="${NOMBRE_ZONA[zona]}: ${p ? esc(p.nombre) : 'vacío'}">${foto}<span class="ranura__num" aria-hidden="true">${ORDEN[zona]}</span></div>
      <div class="ranura__info">
        <span class="ranura__zona">${NOMBRE_ZONA[zona]}</span>
        <span class="ranura__nombre">${p ? esc(p.nombre) : 'Arrastra una prenda aquí'}</span>
        ${p ? `<span class="ranura__tipo">${TIPOS[p.zona][p.tipo]}</span>` : ''}
      </div>
      ${p ? `<button type="button" class="ranura__quitar" data-quitar="${zona}" aria-label="Quitar ${esc(p.nombre)}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="m4 4 8 8M12 4l-8 8"/></svg></button>` : ''}
    </div>`;
  }).join('');
}

// Etiquetas numeradas clavadas en cada prenda del maniquí (siguen a la cámara)
function pintarMarcas() {
  const caja = $('#marcas');
  if (!caja) return;
  const antes = new Set([...caja.children].map((b) => b.dataset.clave));
  caja.innerHTML = ZONAS.map((z) => {
    const p = porId(estado.equipado[z]);
    if (!p) return '';
    const clave = `${z}:${p.id}`;
    return `<button type="button" class="marca3d ${antes.has(clave) ? '' : 'is-nueva'}" data-zona="${z}" data-clave="${clave}" style="--n:${ORDEN[z] - 1}" hidden>
      <span class="marca3d__num">${ORDEN[z]}</span><span class="marca3d__texto">${esc(p.nombre)}</span></button>`;
  }).join('');
}

function seguirMarcas() {
  const pos = maniqui.anclas();
  for (const b of $('#marcas')?.children ?? []) {
    const a = pos[b.dataset.zona];
    b.hidden = !a;
    if (!a) continue;
    b.style.translate = `${a.x.toFixed(1)}px ${a.y.toFixed(1)}px`;
    b.style.setProperty('--frente', a.frente.toFixed(2));
  }
  requestAnimationFrame(seguirMarcas);
}
requestAnimationFrame(seguirMarcas);

// Etiqueta ↔ ranura: señalar una enciende la otra y la zona del maniquí
function enfocar(zona, si) {
  document.querySelector(`.ranura[data-zona="${zona}"]`)?.classList.toggle('is-foco', si);
  document.querySelector(`.marca3d[data-zona="${zona}"]`)?.classList.toggle('is-foco', si);
  if (!arrastre?.activo) maniqui.resaltar(si ? zona : null);
}
for (const [sel, hijo] of [['#marcas', '.marca3d'], ['#ranuras', '.ranura.is-llena']]) {
  if (!$(sel)) continue;
  $(sel).addEventListener('pointerover', (e) => { const el = e.target.closest(hijo); if (el) enfocar(el.dataset.zona, true); });
  $(sel).addEventListener('pointerout', (e) => {
    const el = e.target.closest(hijo);
    if (el && !el.contains(e.relatedTarget)) enfocar(el.dataset.zona, false);
  });
  $(sel).addEventListener('focusin', (e) => { const el = e.target.closest(hijo); if (el) enfocar(el.dataset.zona, true); });
  $(sel).addEventListener('focusout', (e) => { const el = e.target.closest(hijo); if (el) enfocar(el.dataset.zona, false); });
}
$('#marcas')?.addEventListener('click', (e) => {
  const b = e.target.closest('.marca3d');
  const ranura = b && document.querySelector(`.ranura[data-zona="${b.dataset.zona}"]`);
  if (!ranura) return;
  ranura.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  pulso(ranura, 'is-llamada', 900);
});

function pintarArmario() {
  contarFiltros();
  const total = estado.prendas.length;
  $('#contador').textContent = `${total} de ${CAPACIDAD}`;
  $('#barraCapacidad').style.width = `${Math.min(100, (total / CAPACIDAD) * 100)}%`;
  $('.capacidad').classList.toggle('is-llena', total >= CAPACIDAD * 0.9);

  const lista = estado.prendas.filter((p) => estado.filtro === 'todo' || p.zona === estado.filtro);
  const equipados = new Set(Object.values(estado.equipado));
  const CODIGO = { torso: 'TR', piernas: 'PN', pies: 'PS' };
  const cuenta = {};
  const llenas = lista.map((p) => `<li class="celda" style="--i:${Math.min(lista.indexOf(p), 12)}">
      <button type="button" class="item ${equipados.has(p.id) ? 'is-eq' : ''} ${estado.seleccion === p.id ? 'is-sel' : ''}"
        data-id="${p.id}" aria-label="${esc(p.nombre)}, ${TIPOS[p.zona][p.tipo]}${equipados.has(p.id) ? ', puesta' : ''}">
        <span class="item__foto"><img src="${estado.urls.get(p.id)}" alt="" draggable="false"><span class="item__codigo" aria-hidden="true">${CODIGO[p.zona]}-${String((cuenta[p.zona] = (cuenta[p.zona] ?? 0) + 1)).padStart(2, '0')}</span></span>
        <span class="item__nombre">${esc(p.nombre)}</span>
        <span class="item__tipo">${TIPOS[p.zona][p.tipo]}</span>
      </button></li>`);
  // Huecos libres como en un alijo: completan la fila y dejan una fila más a la vista
  const vacias = lista.length ? ((3 - (lista.length % 3)) % 3) + 3 : 6;
  $('#rejilla').innerHTML = llenas.join('') + '<li class="celda celda--libre" aria-hidden="true"><span class="item__foto"></span></li>'.repeat(vacias);
}

function pintarDetalle() {
  const el = $('#detalle');
  const p = porId(estado.seleccion);
  el.hidden = !p;
  if (!p) return;
  const puesto = estado.equipado[p.zona] === p.id;
  el.innerHTML = `<img src="${estado.urls.get(p.id)}" alt="">
    <div><h3>${esc(p.nombre)}</h3>
      <p>${TIPOS[p.zona][p.tipo]}, ${NOMBRE_ZONA[p.zona].toLowerCase()}</p>
      <p><span class="muestra" style="background:${p.color}"></span>${p.color}</p></div>
    <div class="detalle__acciones">
      <button type="button" class="btn btn--claro" data-accion="${puesto ? 'quitar' : 'equipar'}">${puesto ? 'Quitar' : 'Ponerla'}</button>
      <button type="button" class="btn btn--peligro" data-accion="borrar">Eliminar</button>
    </div>`;
}

/* ---------- Clics ---------- */
let ignorarClic = false;

$('#rejilla').addEventListener('click', (e) => {
  const item = e.target.closest('.item');
  if (!item || ignorarClic) return;
  estado.seleccion = estado.seleccion === item.dataset.id ? null : item.dataset.id;
  // Sin repintar la rejilla: así el doble clic sigue cayendo en el mismo botón
  document.querySelectorAll('.item').forEach((b) => b.classList.toggle('is-sel', b.dataset.id === estado.seleccion));
  pintarDetalle();
});
$('#rejilla').addEventListener('dblclick', (e) => {
  const item = e.target.closest('.item');
  if (item) equipar(item.dataset.id);
});
$('#rejilla').addEventListener('contextmenu', (e) => e.target.closest('.item') && e.preventDefault());

$('#looks').addEventListener('click', async (e) => {
  const borrar = e.target.closest('[data-borrar]');
  if (borrar) {
    const i = Number(borrar.dataset.borrar);
    const c = estado.conjuntos[i];
    if (!(await preguntar(`¿Borrar el look «${c.nombre}»? Las prendas siguen en tu armario.`, 'Borrar'))) return;
    estado.conjuntos.splice(i, 1);
    if (i === estado.conjunto) lookAplicado = false;
    else if (i < estado.conjunto) estado.conjunto -= 1;
    estado.conjunto = Math.min(estado.conjunto, Math.max(0, estado.conjuntos.length - 1));
    guardarConjuntos();
    pintarConjunto();
    return avisar('Look borrado');
  }
  const fila = e.target.closest('.look-fila');
  if (!fila) return;
  const paso = Number(fila.dataset.indice) - estado.conjunto;
  if (paso || !lookAplicado) cambiarConjunto(paso);
});

$('#ranuras').addEventListener('click', (e) => {
  const boton = e.target.closest('[data-quitar]');
  if (boton) quitar(boton.dataset.quitar);
});

$('#detalle').addEventListener('click', async (e) => {
  const accion = e.target.closest('[data-accion]')?.dataset.accion;
  const p = porId(estado.seleccion);
  if (!accion || !p) return;
  if (accion === 'equipar') equipar(p.id);
  if (accion === 'quitar') quitar(p.zona);
  if (accion === 'borrar' && await preguntar(`¿Eliminar «${p.nombre}» del armario?`, 'Eliminar')) {
    if (estado.equipado[p.zona] === p.id) quitar(p.zona);
    await almacen.borrar(p.id);
    URL.revokeObjectURL(estado.urls.get(p.id));
    estado.prendas = estado.prendas.filter((x) => x.id !== p.id);
    estado.seleccion = null;
    pintar();
    avisar('Prenda eliminada');
  }
});

document.querySelector('.filtros').addEventListener('click', (e) => {
  const boton = e.target.closest('.filtro');
  if (!boton) return;
  estado.filtro = boton.dataset.filtro;
  document.querySelectorAll('.filtro').forEach((b) => {
    b.classList.toggle('is-activo', b === boton);
    b.setAttribute('aria-pressed', b === boton);
  });
  pintarArmario();
  // Entrada escalonada de las fichas al cambiar de filtro
  $('#rejilla').classList.remove('is-entrando');
  void $('#rejilla').offsetWidth;
  $('#rejilla').classList.add('is-entrando');
});


// Cuántas prendas hay en cada filtro
function contarFiltros() {
  for (const b of document.querySelectorAll('.filtro')) {
    const z = b.dataset.filtro;
    const n = z === 'todo' ? estado.prendas.length : estado.prendas.filter((p) => p.zona === z).length;
    let el = b.querySelector('.filtro__n');
    if (!el) { el = document.createElement('span'); el.className = 'filtro__n'; b.append(el); }
    el.textContent = n;
  }
}

$('#btnVista').addEventListener('click', () => maniqui.resetVista());

/* ---------- Modo claro y oscuro ---------- */
const raiz = document.documentElement;
const sistemaOscuro = matchMedia('(prefers-color-scheme: dark)');
function ponerTema(tema, guardar) {
  raiz.dataset.tema = tema;
  const oscuro = tema === 'oscuro';
  $('#btnTema').setAttribute('aria-label', oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  $('#colorTema').content = oscuro ? '#191715' : '#f7f5f1';
  if (guardar) try { localStorage.setItem('taquilla-tema', tema); } catch {}
}
ponerTema(raiz.dataset.tema || 'claro', false);
$('#btnTema').addEventListener('click', () => ponerTema(raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro', true));
// Sin preferencia guardada, sigue los cambios del sistema
sistemaOscuro.addEventListener('change', (e) => {
  let guardado = null;
  try { guardado = localStorage.getItem('taquilla-tema'); } catch {}
  if (!guardado) ponerTema(e.matches ? 'oscuro' : 'claro', false);
});

/* ---------- Vista a pantalla completa: el maniquí solo gira aquí ---------- */
const visor = $('#visor');
const AYUDA = {
  quieto: 'Suelta una prenda sobre el maniquí. Púlsalo para verlo en grande y girarlo.',
  libre: 'Arrastra para girarlo y usa la rueda o dos dedos para acercarte.',
};
function vistaAmplia(si) {
  if (visor.classList.contains('is-amplio') === si) return;
  visor.classList.toggle('is-amplio', si);
  document.body.classList.toggle('vista-abierta', si);
  maniqui.libre(si);
  $('#visorAyuda').textContent = AYUDA[si ? 'libre' : 'quieto'];
  (si ? $('#btnCerrarVista') : $('#btnAmpliar')).focus({ preventScroll: true });
}
$('#btnAmpliar').addEventListener('click', () => vistaAmplia(true));
$('#btnCerrarVista').addEventListener('click', () => vistaAmplia(false));
visor.addEventListener('click', (e) => {
  if (e.target.classList.contains('visor__lienzo') && !visor.classList.contains('is-amplio')) vistaAmplia(true);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && visor.classList.contains('is-amplio')) vistaAmplia(false);
});

/* ---------- Arrastrar y soltar (ratón y táctil) ---------- */
let arrastre = null;

document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('[data-quitar]')) return;
  const item = e.target.closest('.item');
  const caja = e.target.closest('.ranura__caja.is-llena');
  if (!item && !caja) return;
  const zona = caja?.closest('.ranura').dataset.zona;
  arrastre = {
    id: item ? item.dataset.id : estado.equipado[zona],
    desdeRanura: zona ?? null,
    origen: item ?? caja,
    x0: e.clientX, y0: e.clientY,
    tactil: e.pointerType !== 'mouse',
    activo: false,
  };
  if (arrastre.tactil) arrastre.espera = setTimeout(() => arrastre && empezar(arrastre.x0, arrastre.y0), 260);
});

document.addEventListener('pointermove', (e) => {
  if (!arrastre) return;
  if (!arrastre.activo) {
    const d = Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0);
    if (arrastre.tactil) {
      if (d > 10) cancelar(); // el usuario está haciendo scroll
      return;
    }
    if (d < 6) return;
    empezar(e.clientX, e.clientY);
  }
  mover(e.clientX, e.clientY);
});

document.addEventListener('pointerup', () => {
  if (!arrastre) return;
  if (arrastre.activo) {
    soltar();
    ignorarClic = true;
    setTimeout(() => (ignorarClic = false));
  }
  cancelar();
});
document.addEventListener('pointercancel', () => arrastre && cancelar());
document.addEventListener('touchmove', (e) => arrastre?.activo && e.preventDefault(), { passive: false });
document.addEventListener('keydown', (e) => e.key === 'Escape' && arrastre && cancelar());

function empezar(x, y) {
  const p = porId(arrastre.id);
  if (!p) return cancelar();
  arrastre.activo = true;
  arrastre.zona = p.zona;
  navigator.vibrate?.(15);
  const fantasma = document.createElement('div');
  fantasma.className = 'fantasma';
  fantasma.innerHTML = `<img src="${estado.urls.get(p.id)}" alt="">`;
  document.body.append(fantasma);
  arrastre.fantasma = fantasma;
  arrastre.origen.classList.add('is-origen');
  document.body.classList.add('arrastrando');
  document.querySelectorAll('.ranura').forEach((r) => {
    r.classList.add(r.dataset.zona === p.zona ? 'is-valida' : 'is-invalida');
  });
  mover(x, y);
}

function mover(x, y) {
  arrastre.fantasma.style.transform = `translate(${x - 42}px, ${y - 42}px)`;
  const bajo = document.elementFromPoint(x, y);
  const objetivo = bajo?.closest('.ranura, #visor, .armario') ?? null;
  if (objetivo === arrastre.objetivo) return;
  arrastre.objetivo?.classList.remove('is-sobre');
  objetivo?.classList.add('is-sobre');
  arrastre.objetivo = objetivo;
  maniqui.resaltar(objetivo?.id === 'visor' ? arrastre.zona : null);
}

function soltar() {
  const { objetivo, id, zona, desdeRanura } = arrastre;
  if (!objetivo) return;
  if (objetivo.id === 'visor') {
    if (!desdeRanura) {
      pulso(objetivo, 'is-suelta');
      equipar(id);
    }
  } else if (objetivo.classList.contains('ranura')) {
    if (objetivo.dataset.zona === zona) {
      if (!desdeRanura) equipar(id);
    } else {
      objetivo.classList.add('is-rechazo');
      avisar(`Eso no va en ${NOMBRE_ZONA[objetivo.dataset.zona].toLowerCase()}`);
      setTimeout(() => objetivo.classList.remove('is-rechazo'), 320);
    }
  } else if (objetivo.classList.contains('armario') && desdeRanura) {
    quitar(desdeRanura);
  }
}

function cancelar() {
  if (!arrastre) return;
  clearTimeout(arrastre.espera);
  arrastre.fantasma?.remove();
  arrastre.origen.classList.remove('is-origen');
  arrastre.objetivo?.classList.remove('is-sobre');
  document.body.classList.remove('arrastrando');
  document.querySelectorAll('.ranura').forEach((r) => r.classList.remove('is-valida', 'is-invalida', 'is-sobre'));
  if (arrastre.activo) maniqui.resaltar(null);
  arrastre = null;
}

/* ---------- Subir prenda ---------- */
const dlg = $('#dlgSubir');
const form = $('#formSubir');
let fotoActual = null;
let procesada = null;

function rellenarTipos() {
  const zona = form.zona.value;
  $('#inTipo').innerHTML = Object.entries(TIPOS[zona]).map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
}

function pintarPrevia() {
  if (!fotoActual) return;
  procesada = procesarFoto(fotoActual, { quitarFondo: $('#inFondo').checked });
  const previa = $('#previa');
  previa.width = procesada.canvas.width;
  previa.height = procesada.canvas.height;
  previa.getContext('2d').drawImage(procesada.canvas, 0, 0);
  previa.hidden = false;
  $('#fotoTexto').hidden = true;
}

async function cargarFoto(archivo) {
  if (!archivo) return;
  if (!archivo.type.startsWith('image/')) {
    $('#errorSubir').textContent = 'Ese archivo no es una imagen.';
    return;
  }
  try {
    fotoActual = await createImageBitmap(archivo);
    $('#errorSubir').textContent = '';
    pintarPrevia();
    if (!$('#inNombre').value) $('#inNombre').value = archivo.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 32);
  } catch {
    $('#errorSubir').textContent = 'No se ha podido leer esa imagen.';
  }
}

$('#btnSubir').addEventListener('click', () => {
  form.reset();
  fotoActual = procesada = null;
  $('#previa').hidden = true;
  $('#fotoTexto').hidden = false;
  $('#errorSubir').textContent = '';
  if (estado.filtro !== 'todo') form.zona.value = estado.filtro;
  rellenarTipos();
  dlg.showModal();
});
$('#btnCancelar').addEventListener('click', () => dlg.close());
form.addEventListener('change', (e) => {
  if (e.target.name === 'zona') rellenarTipos();
  if (e.target.id === 'inFondo') pintarPrevia();
  if (e.target.id === 'inFoto') cargarFoto(e.target.files[0]);
});
const zonaFoto = $('#zonaFoto');
zonaFoto.addEventListener('dragover', (e) => { e.preventDefault(); zonaFoto.classList.add('is-encima'); });
zonaFoto.addEventListener('dragleave', () => zonaFoto.classList.remove('is-encima'));
zonaFoto.addEventListener('drop', (e) => {
  e.preventDefault();
  zonaFoto.classList.remove('is-encima');
  cargarFoto(e.dataTransfer.files[0]);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const error = $('#errorSubir');
  if (!procesada) return (error.textContent = 'Falta la foto de la prenda.');
  if (estado.prendas.length >= CAPACIDAD) return (error.textContent = 'El armario está lleno.');
  const nombre = $('#inNombre').value.trim();
  if (!nombre) return (error.textContent = 'Ponle un nombre.');
  const prenda = await crearPrenda({ nombre, zona: form.zona.value, tipo: $('#inTipo').value }, procesada);
  dlg.close();
  estado.seleccion = prenda.id;
  await equipar(prenda.id);
  avisar('Prenda guardada');
});

/* ---------- Conjuntos ---------- */
const guardarConjuntos = () => almacen.guardarConjuntos(estado.conjuntos).catch(errorNube);

function pintarConjunto() {
  pintarLooks();
  const lista = estado.conjuntos;
  const actual = lookAplicado ? lista[estado.conjunto] : null;
  $('#conjNombre').value = actual?.nombre ?? '';
  $('#conjNombre').placeholder = 'Look sin guardar';
  $('#conjCuenta').textContent = actual ? `${estado.conjunto + 1}/${lista.length}` : '';
  if (!$('#fichaNombre')) return; // HTML antiguo en caché
  $('#fichaCodigo').textContent = actual ? `Look ${estado.conjunto + 1} de ${lista.length}` : 'Look actual';
  const nombre = actual?.nombre ?? 'Sin guardar';
  if ($('#fichaNombre').textContent !== nombre) {
    $('#fichaNombre').textContent = nombre;
    pulso($('.visor__ficha'), 'is-cambio', 700);
  }
}

// Renombrar el look actual escribiendo en la cabecera
$('#conjNombre').addEventListener('change', () => {
  const actual = lookAplicado ? estado.conjuntos[estado.conjunto] : null;
  const nombre = $('#conjNombre').value.trim();
  if (!actual || !nombre) return pintarConjunto();
  if (estado.conjuntos.some((c, i) => i !== estado.conjunto && c.nombre.toLowerCase() === nombre.toLowerCase())) {
    avisar('Ya tienes un look con ese nombre');
    return pintarConjunto();
  }
  actual.nombre = nombre;
  guardarConjuntos();
  pintarConjunto();
  avisar('Look renombrado');
});

/* Guardar look: se le pone nombre en un diálogo */
const dlgLook = $('#dlgLook');
const existente = (nombre) => estado.conjuntos.findIndex((c) => c.nombre.toLowerCase() === nombre.trim().toLowerCase());

function avisoNombre() {
  const valor = $('#inLook').value.trim();
  $('#lookMensaje').textContent = valor && existente(valor) >= 0 ? 'Ya tienes un look con este nombre: se actualizará.' : '';
}

$('#conjGuardar').addEventListener('click', () => {
  if (!Object.keys(estado.equipado).length) return avisar('Ponte algo antes de guardar el look');
  $('#lookPrevia').innerHTML = ZONAS.map((z) => {
    const p = porId(estado.equipado[z]);
    return p ? `<img src="${estado.urls.get(p.id)}" alt="">` : '<i></i>';
  }).join('');
  const actual = lookAplicado ? estado.conjuntos[estado.conjunto] : null;
  $('#inLook').value = actual?.nombre ?? '';
  avisoNombre();
  dlgLook.showModal();
  $('#inLook').select();
});
$('#inLook').addEventListener('input', avisoNombre);
$('#btnCancelarLook').addEventListener('click', () => dlgLook.close());
$('#formLook').addEventListener('submit', (e) => {
  e.preventDefault();
  const nombre = $('#inLook').value.trim();
  if (!nombre) return;
  const datos = { nombre, prendas: { ...estado.equipado } };
  const i = existente(nombre);
  if (i >= 0) estado.conjuntos[i] = datos;
  else estado.conjuntos.push(datos);
  estado.conjunto = i >= 0 ? i : estado.conjuntos.length - 1;
  lookAplicado = true;
  guardarConjuntos();
  pintarConjunto();
  dlgLook.close();
  avisar(i >= 0 ? `Look «${nombre}» actualizado` : `Look «${nombre}» guardado`);
});

async function cambiarConjunto(paso) {
  const n = estado.conjuntos.length;
  if (!n) return avisar('Aún no has guardado ningún look');
  estado.conjunto = (estado.conjunto + paso + n) % n;
  lookAplicado = true;
  pulso($('#visor'), 'is-cambio', 450);
  pulso($('#conjNombre'), paso > 0 ? 'is-entra-dcha' : 'is-entra-izda', 350);
  const { prendas } = estado.conjuntos[estado.conjunto];
  for (const zona of ZONAS) {
    if (prendas[zona] && porId(prendas[zona])) await equipar(prendas[zona], { persistir: false });
    else quitar(zona);
  }
  guardarEquipado();
  pintarConjunto();
}
$('#conjAnterior').addEventListener('click', () => cambiarConjunto(-1));
$('#conjSiguiente').addEventListener('click', () => cambiarConjunto(1));

/* ---------- Arranque ---------- */
let usuarioActual = null;

async function iniciar() {
  usuarioActual = await nube.usuario().catch(() => null);
  almacen.usarNube(Boolean(usuarioActual));
  pintarCuenta();
  estado.prendas = (await almacen.todas()).sort((a, b) => a.creada - b.creada);
  // Si falla leer el estado no se bloquea el armario: se empieza sin nada puesto
  estado.equipado = await almacen.leerEquipado().catch((e) => (errorNube(e), {}));
  estado.conjuntos = await almacen.leerConjuntos().catch((e) => (errorNube(e), []));
  estado.conjunto = 0;
  if (usuarioActual && !estado.prendas.length) await ofrecerSubida();
  if (!usuarioActual && !estado.prendas.length && !localStorage.getItem('taquilla:demo')) {
    for (const d of prendasDemo()) await crearPrenda(d, procesarFoto(d.lienzo));
    localStorage.setItem('taquilla:demo', '1');
    const primera = (tipo) => estado.prendas.find((p) => p.tipo === tipo)?.id;
    estado.equipado = { torso: primera('sudadera'), piernas: primera('pantalon'), pies: primera('zapatillas') };
  }
  for (const p of estado.prendas) if (!estado.urls.has(p.id)) estado.urls.set(p.id, URL.createObjectURL(p.imagen));
  for (const zona of ZONAS) {
    const id = estado.equipado[zona];
    if (id && porId(id)) await equipar(id, { persistir: false });
    else delete estado.equipado[zona];
  }
  guardarEquipado();
  pintar();
  pintarConjunto();
}

// Vacía lo cargado (al entrar o salir de la cuenta) antes de volver a iniciar
function vaciar() {
  for (const url of estado.urls.values()) URL.revokeObjectURL(url);
  estado.urls.clear();
  estado.imagenes.clear();
  for (const zona of ZONAS) maniqui.quitar(zona);
  Object.assign(estado, { prendas: [], equipado: {}, conjuntos: [], conjunto: 0, seleccion: null });
  lookAplicado = false;
}

const arrancar = () => iniciar().catch((err) => {
  console.error(err);
  pintar();
  pintarConjunto();
  avisar('No se ha podido abrir el armario');
});

// Primera vez en la cuenta: subir lo que hay en este dispositivo
async function ofrecerSubida() {
  const locales = await almacen.prendasLocales();
  if (!locales.length || !(await preguntar(`Tienes ${locales.length} prendas en este dispositivo. ¿Las subo a tu cuenta?`, 'Subir'))) return;
  avisar('Subiendo tu armario…');
  for (const p of locales) await almacen.guardar(p);
  estado.prendas = locales.sort((a, b) => a.creada - b.creada);
  estado.conjuntos = almacen.conjuntosLocales();
  await almacen.guardarConjuntos(estado.conjuntos);
  estado.equipado = JSON.parse(localStorage.getItem('taquilla:equipado') ?? '{}');
  avisar('Armario subido a tu cuenta');
}

/* ---------- Cuenta ---------- */
const dlgCuenta = $('#dlgCuenta');
const formCuenta = $('#formCuenta');
let modoCuenta = 'entrar';

function mensajeCuenta(texto, ok = false) {
  const el = $('#cuentaMensaje');
  el.textContent = texto;
  el.classList.toggle('is-ok', ok);
}

function pintarCuenta() {
  const dentro = Boolean(usuarioActual);
  const inicial = $('#cuentaInicial');
  inicial.hidden = !dentro;
  inicial.textContent = dentro ? usuarioActual.email[0].toUpperCase() : '';
  $('#iconoCuenta').hidden = dentro;
  $('#btnCuenta').setAttribute('aria-label', dentro ? `Cuenta de ${usuarioActual.email}` : 'Entrar o crear cuenta');
  document.querySelector('.marca__texto small').textContent = dentro ? 'Guardado en tu cuenta' : 'Guardado en este dispositivo';
  $('#cuentaFuera').disabled = dentro;
  $('#cuentaFuera').hidden = dentro;
  $('#cuentaDentro').hidden = !dentro;
  $('#cuentaCorreo').textContent = dentro ? usuarioActual.email : '';
  $('#btnCuentaAccion').textContent = dentro ? 'Cerrar sesión' : modoCuenta === 'entrar' ? 'Entrar' : 'Crear cuenta';
}

$('#btnCuenta').addEventListener('click', () => {
  mensajeCuenta(nube.configurado ? '' : 'Las cuentas aún no están activadas: falta poner los datos del proyecto en js/config.js.');
  $('#btnCuentaAccion').disabled = !nube.configurado;
  pintarCuenta();
  dlgCuenta.showModal();
});
$('#btnCerrarCuenta').addEventListener('click', () => dlgCuenta.close());
formCuenta.addEventListener('change', (e) => {
  if (e.target.name !== 'modo') return;
  modoCuenta = e.target.value;
  $('#inClave').autocomplete = modoCuenta === 'entrar' ? 'current-password' : 'new-password';
  pintarCuenta();
});

formCuenta.addEventListener('submit', async (e) => {
  e.preventDefault();
  const boton = $('#btnCuentaAccion');
  boton.disabled = true;
  try {
    if (usuarioActual) {
      await nube.salir();
      dlgCuenta.close();
    } else if (modoCuenta === 'entrar') {
      await nube.entrar($('#inCorreo').value.trim(), $('#inClave').value);
      dlgCuenta.close();
    } else {
      const confirmar = await nube.registrar($('#inCorreo').value.trim(), $('#inClave').value);
      if (confirmar) mensajeCuenta('Cuenta creada. Revisa tu correo y pulsa el enlace para activarla.', true);
      else dlgCuenta.close();
    }
  } catch (err) {
    // Códigos de error de Firebase Authentication
    const textos = {
      'auth/invalid-credential': 'Correo o contraseña incorrectos.',
      'auth/invalid-email': 'Ese correo no es válido.',
      'auth/email-already-in-use': 'Ya hay una cuenta con ese correo.',
      'auth/weak-password': 'La contraseña es demasiado débil (mínimo 6 caracteres).',
      'auth/too-many-requests': 'Demasiados intentos. Prueba dentro de un rato.',
      'auth/network-request-failed': 'Sin conexión. Revisa internet.',
      'auth/operation-not-allowed': 'El acceso con correo no está activado en Firebase.',
    };
    mensajeCuenta(textos[err.code] ?? err.message ?? 'No se ha podido completar.');
  } finally {
    boton.disabled = false;
  }
});

// Entrar o salir de la cuenta recarga el armario desde el sitio que toca
// (se escucha después del primer arranque para no iniciar dos veces al recargar con sesión)
arrancar().then(() => nube.alCambiarSesion((evento, user) => {
  if ((user?.id ?? null) === (usuarioActual?.id ?? null)) return;
  vaciar();
  arrancar().then(() => avisar(user ? 'Sesión iniciada' : 'Sesión cerrada'));
}));
