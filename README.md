# Taquilla

Armario personal en 3D: sube fotos de tu ropa, equípala por zonas (torso, piernas y pies) arrastrándola al maniquí y guarda tus looks con nombre.

- HTML, CSS y JavaScript sin frameworks ni build. Three.js r170 por CDN.
- Maniquí y prendas generados con Blender (MPFB, CC0) en `blender/`.
- Cuentas y guardado en la nube con Firebase (Auth + Firestore). Sin sesión, todo se guarda en el navegador.

## Probarlo en local

```
python -m http.server 5503
```

y abre http://localhost:5503.

La configuración de Firebase de `js/config.js` es pública por diseño: los datos están protegidos por las reglas de `firebase/firestore.rules`.
