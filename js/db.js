const ALMACEN = 'prendas';
let conexion;

function abrir() {
  conexion ??= new Promise((ok, ko) => {
    const peticion = indexedDB.open('taquilla', 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore(ALMACEN, { keyPath: 'id' });
    peticion.onsuccess = () => ok(peticion.result);
    peticion.onerror = () => ko(peticion.error);
  });
  return conexion;
}

async function operar(modo, accion) {
  const db = await abrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(ALMACEN, modo);
    const peticion = accion(tx.objectStore(ALMACEN));
    tx.oncomplete = () => ok(peticion?.result);
    tx.onerror = () => ko(tx.error);
  });
}

export const todas = () => operar('readonly', (s) => s.getAll());
export const guardar = (prenda) => operar('readwrite', (s) => s.put(prenda));
export const borrar = (id) => operar('readwrite', (s) => s.delete(id));
