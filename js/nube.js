// Cuentas y datos en Firebase: Authentication (correo y contraseña) y Cloud Firestore.
// Las fotos van dentro de Firestore en WebP (base64, < 1 MB por prenda), así no hace falta
// Cloud Storage ni el plan de pago. Se carga solo si js/config.js tiene la configuración.
import { FIREBASE } from './config.js';

const VERSION = '13.4.0';
const CDN = `https://www.gstatic.com/firebasejs/${VERSION}`;
export const configurado = Boolean(FIREBASE.apiKey && FIREBASE.projectId);

let servicios = null;

async function fb() {
  if (!configurado) throw new Error('Firebase no está configurado');
  if (!servicios) {
    const [app, auth, fs] = await Promise.all([
      import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`),
    ]);
    const aplicacion = app.initializeApp(FIREBASE);
    servicios = { a: auth, f: fs, auth: auth.getAuth(aplicacion), db: fs.getFirestore(aplicacion) };
  }
  return servicios;
}

const persona = (u) => (u ? { id: u.uid, email: u.email } : null);

/* ---------- Sesión ---------- */
export async function usuario() {
  if (!configurado) return null;
  const { auth } = await fb();
  await auth.authStateReady();
  return persona(auth.currentUser);
}

export async function alCambiarSesion(funcion) {
  if (!configurado) return;
  const { a, auth } = await fb();
  a.onAuthStateChanged(auth, (u) => funcion(u ? 'SIGNED_IN' : 'SIGNED_OUT', persona(u)));
}

export async function entrar(correo, clave) {
  const { a, auth } = await fb();
  await a.signInWithEmailAndPassword(auth, correo, clave);
}

// Firebase deja entrar nada más crear la cuenta: no hace falta confirmar el correo
export async function registrar(correo, clave) {
  const { a, auth } = await fb();
  await a.createUserWithEmailAndPassword(auth, correo, clave);
  return false;
}

export async function salir() {
  const { a, auth } = await fb();
  await a.signOut(auth);
}

/* ---------- Rutas: todo cuelga de users/{uid} ---------- */
async function ruta() {
  const s = await fb();
  const uid = s.auth.currentUser?.uid;
  if (!uid) throw new Error('No hay sesión');
  return { ...s, uid };
}

// PNG con transparencia -> WebP en base64 (mucho más ligero y conserva el fondo transparente)
async function codificar(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  for (const calidad of [0.9, 0.75, 0.6]) {
    const webp = await new Promise((ok) => c.toBlob(ok, 'image/webp', calidad));
    const datos = await new Promise((ok) => {
      const lector = new FileReader();
      lector.onload = () => ok(lector.result);
      lector.readAsDataURL(webp);
    });
    const [cabecera, base64] = datos.split(',');
    if (base64.length < 900_000) return { mime: cabecera.slice(5, cabecera.indexOf(';')), base64 };
  }
  throw new Error('La foto es demasiado grande');
}

const decodificar = async (mime, base64) => (await fetch(`data:${mime};base64,${base64}`)).blob();

/* ---------- Prendas ---------- */
export async function todas() {
  const { f, db, uid } = await ruta();
  const instantanea = await f.getDocs(f.query(f.collection(db, 'users', uid, 'prendas'), f.orderBy('creada')));
  return Promise.all(instantanea.docs.map(async (d) => {
    const x = d.data();
    return {
      id: d.id, nombre: x.nombre, zona: x.zona, tipo: x.tipo, color: x.color, bbox: x.bbox,
      imagen: await decodificar(x.mime, x.imagen), creada: x.creada,
    };
  }));
}

export async function guardar(prenda) {
  const { f, db, uid } = await ruta();
  const { mime, base64 } = await codificar(prenda.imagen);
  await f.setDoc(f.doc(db, 'users', uid, 'prendas', prenda.id), {
    nombre: prenda.nombre, zona: prenda.zona, tipo: prenda.tipo, color: prenda.color,
    bbox: prenda.bbox, creada: prenda.creada, mime, imagen: base64,
  });
}

export async function borrar(id) {
  const { f, db, uid } = await ruta();
  await f.deleteDoc(f.doc(db, 'users', uid, 'prendas', id));
}

/* ---------- Conjuntos y lo que lleva puesto (un solo documento) ---------- */
async function estadoDoc() {
  const { f, db, uid } = await ruta();
  return { f, ref: f.doc(db, 'users', uid, 'datos', 'estado') };
}

async function leerEstado() {
  const { f, ref } = await estadoDoc();
  const d = await f.getDoc(ref);
  return d.exists() ? d.data() : {};
}

export const leerConjuntos = async () => (await leerEstado()).conjuntos ?? [];
export const leerEquipado = async () => (await leerEstado()).equipado ?? {};

export async function guardarConjuntos(conjuntos) {
  const { f, ref } = await estadoDoc();
  await f.setDoc(ref, { conjuntos }, { merge: true });
}

export async function guardarEquipado(equipado) {
  const { f, ref } = await estadoDoc();
  await f.setDoc(ref, { equipado }, { merge: true });
}
