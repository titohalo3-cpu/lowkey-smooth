"""Genera la textura de piel del personaje en el mapa UV de MakeHuman/MPFB.

Usa las máscaras en escala de grises que trae MPFB (labios, orejas, párpados,
uñas, areolas, cara) y ruido a varias escalas para manchas y poros.

Uso:  python blender/generar_piel.py [carpeta_salida]
Salida: piel.jpg (color, 2048 px, con las cejas pintadas), piel_normal.jpg (poros, baldosa
        repetible) y pelo.png (altura de cada pelo, baldosa repetible).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

MPFB = os.path.join(os.environ['APPDATA'], 'Blender Foundation', 'Blender', '5.3', 'extensions', 'user_default', 'mpfb', 'data', 'textures')
SALIDA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'modelos')
T = 2048
azar = np.random.default_rng(7)


def mascara(nombre, desenfoque=6):
    im = Image.open(os.path.join(MPFB, f'mpfb_{nombre}.jpg')).convert('L').resize((T, T), Image.LANCZOS)
    if desenfoque:
        im = im.filter(ImageFilter.GaussianBlur(desenfoque))
    return np.asarray(im, dtype=np.float32)[..., None] / 255.0


def ruido(celdas):
    """Ruido suave: rejilla aleatoria pequeña ampliada con interpolación bicúbica."""
    r = azar.random((celdas, celdas)).astype(np.float32)
    im = Image.fromarray((r * 255).astype(np.uint8)).resize((T, T), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0 - 0.5


def mezclar(base, color, m):
    return base * (1 - m) + np.array(color, np.float32) / 255.0 * m


# Color base y variación (manchas grandes, rojeces medias, poros)
piel = np.ones((T, T, 3), np.float32) * np.array([198, 152, 127], np.float32) / 255.0
manchas = ruido(12) * 0.08 + ruido(40) * 0.05
piel *= 1 + manchas[..., None] * np.array([1.0, 0.85, 0.8], np.float32)
rojez = np.clip(ruido(24) * 2, 0, 1)[..., None] * 0.06
piel = mezclar(piel, (190, 110, 100), rojez)
poros = ruido(700) * 0.05 + ruido(300) * 0.03
piel *= 1 + poros[..., None]

# Zonas con color propio
piel = mezclar(piel, (200, 140, 118), mascara('face', 20) * 0.18)  # cara algo más sonrosada
piel = mezclar(piel, (186, 112, 104), mascara('ears', 10) * 0.35)
piel = mezclar(piel, (172, 120, 104), mascara('eyelids', 4) * 0.45)
piel = mezclar(piel, (160, 88, 84), mascara('lips', 3) * 0.85)
piel = mezclar(piel, (150, 98, 82), mascara('aureolae', 3) * 0.7)
for zona in ('crotch', 'genitals'):
    piel = mezclar(piel, (160, 118, 98), mascara(zona, 8) * 0.4)
uñas = mascara('fingernails', 2) + mascara('toenails', 2)
piel = mezclar(piel, (226, 192, 182), np.clip(uñas, 0, 1) * 0.9)

# Cejas pintadas en la piel: la máscara la calcula Blender (blender/cejas_mascara.png)
ruta_cejas = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cejas_mascara.png')
if os.path.exists(ruta_cejas):
    m = Image.open(ruta_cejas).convert('L').resize((T, T)).filter(ImageFilter.GaussianBlur(0.8))
    m = np.asarray(m, np.float32) / 255.0
    pelos = np.clip(0.8 + ruido(1400) * 1.4 + ruido(500) * 0.8, 0, 1)
    piel = mezclar(piel, (46, 34, 27), np.clip(m * pelos * 1.3, 0, 0.95)[..., None])

os.makedirs(SALIDA, exist_ok=True)
Image.fromarray((np.clip(piel, 0, 1) * 255).astype(np.uint8)).save(os.path.join(SALIDA, 'piel.jpg'), quality=88)

# Relieve: poros en una baldosa repetible (la web la repite sobre todo el cuerpo)
B = 512


def ruido_baldosa(escala):
    """Ruido filtrado en frecuencia: se repite sin costuras."""
    f = np.fft.fft2(azar.standard_normal((B, B)))
    k = np.fft.fftfreq(B)
    r2 = k[:, None] ** 2 + k[None, :] ** 2
    return np.real(np.fft.ifft2(f * np.exp(-r2 * escala)))


alto = ruido_baldosa(4000) + 0.5 * ruido_baldosa(800)
alto /= np.abs(alto).max()
gy = np.roll(alto, -1, 0) - np.roll(alto, 1, 0)
gx = np.roll(alto, -1, 1) - np.roll(alto, 1, 1)
fuerza = 3.0
n = np.dstack((-gx * fuerza, gy * fuerza, np.ones_like(alto)))
n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(SALIDA, 'piel_normal.jpg'), quality=90)
print('PIEL', os.path.getsize(os.path.join(SALIDA, 'piel.jpg')), 'NORMAL', os.path.getsize(os.path.join(SALIDA, 'piel_normal.jpg')))

# Pelo corto: cada texel es un pelo; su valor es la altura (la web descarta capas por encima)
B = 256
semilla = azar.random((B, B)).astype(np.float32)
f = np.fft.fft2(azar.standard_normal((B, B)))
k = np.fft.fftfreq(B)
grumos = np.real(np.fft.ifft2(f * np.exp(-(k[:, None] ** 2 + k[None, :] ** 2) * 900)))
grumos = (grumos - grumos.min()) / (grumos.max() - grumos.min())
altura = np.clip(semilla ** 0.6 * (0.55 + 0.6 * grumos), 0, 1)
Image.fromarray((altura * 255).astype(np.uint8), 'L').save(os.path.join(SALIDA, 'pelo.png'))

print('PELO', os.path.getsize(os.path.join(SALIDA, 'pelo.png')))
