// Punto único de guardado: en la nube si hay sesión, si no en este dispositivo.
import * as local from './db.js';
import * as nube from './nube.js';

let enNube = false;
export const usarNube = (si) => (enNube = si);
export const estaEnNube = () => enNube;

const leer = (k, def) => JSON.parse(localStorage.getItem(k) ?? 'null') ?? def;
const escribir = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const todas = () => (enNube ? nube.todas() : local.todas());
export const guardar = (p) => (enNube ? nube.guardar(p) : local.guardar(p));
export const borrar = (id) => (enNube ? nube.borrar(id) : local.borrar(id));

export const leerConjuntos = async () => (enNube ? nube.leerConjuntos() : leer('taquilla:conjuntos', []));
export const guardarConjuntos = async (lista) => (enNube ? nube.guardarConjuntos(lista) : escribir('taquilla:conjuntos', lista));
export const leerEquipado = async () => (enNube ? nube.leerEquipado() : leer('taquilla:equipado', {}));
export const guardarEquipado = async (e) => (enNube ? nube.guardarEquipado(e) : escribir('taquilla:equipado', e));

// Lo guardado en este dispositivo, para ofrecer subirlo a la cuenta
export const prendasLocales = () => local.todas();
export const conjuntosLocales = () => leer('taquilla:conjuntos', []);
