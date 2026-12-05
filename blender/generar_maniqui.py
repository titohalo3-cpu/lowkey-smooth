"""Genera el personaje y las prendas de Taquilla y los exporta a GLB.

Requisito: la extensión MPFB (MakeHuman para Blender) instalada y activa.
Uso (sin abrir la interfaz; sin --factory-startup para que cargue MPFB):
  blender -b --python blender/generar_maniqui.py -- modelos/maniqui.glb [carpeta_previas]

Contenido del GLB:
- "Esqueleto": rig Mixamo de MPFB con la animación "idle".
- "Cuerpo": humano realista de MPFB (CC0) con el atributo "_region" para ocultar
  en la web las zonas que tapa la ropa. "Ojos", "Pelo" e "Interior" (ropa interior).
- "prenda_<tipo>[_pieza]": cada prenda, unida al mismo esqueleto. UV pensadas
  para la textura de la web: foto delante (u 0-0.5), espalda (0.5-0.75), mangas (0.75-1).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SALIDA = os.path.abspath(ARGS[0] if ARGS else 'modelos/maniqui.glb')
PREVIAS = os.path.abspath(ARGS[1]) if len(ARGS) > 1 else None

# ---------------------------------------------------------------- escena limpia
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for coleccion in (bpy.data.meshes, bpy.data.armatures, bpy.data.actions, bpy.data.cameras, bpy.data.lights):
    for d in list(coleccion):
        coleccion.remove(d)
escena = bpy.context.scene
raiz = escena.collection

clamp = lambda t: max(0.0, min(1.0, t))
LADOS = ((1, 'Left'), (-1, 'Right'))  # +X es la izquierda del personaje (mira hacia -Y)
PREFIJO = 'mixamorig:'
base = lambda n: n.split(':')[-1]

# ---------------------------------------------------------------- humano MPFB
macro = TargetService.get_default_macro_info_dict()
macro.update({'gender': 1.0, 'age': 0.5, 'muscle': 0.68, 'weight': 0.52, 'proportions': 0.7, 'height': 0.5})
macro['race'] = {'caucasian': 0.6, 'african': 0.2, 'asian': 0.2}
cuerpo = HumanService.create_human(macro_detail_dict=macro)
TargetService.bake_targets(cuerpo)
esqueleto = HumanService.add_builtin_rig(cuerpo, 'mixamo')
cuerpo.name = cuerpo.data.name = 'Cuerpo'
esqueleto.name = esqueleto.data.name = 'Esqueleto'
for m in list(cuerpo.modifiers):
    if m.type == 'MASK':
        cuerpo.modifiers.remove(m)
cuerpo_me = cuerpo.data
GRUPOS = [g.name for g in cuerpo.vertex_groups]
IDX = {n: i for i, n in enumerate(GRUPOS)}
HUESOS = {b.name: (esqueleto.matrix_world @ b.head_local, esqueleto.matrix_world @ b.tail_local) for b in esqueleto.data.bones}


def separar(nombre, cond_grupo):
    """Saca a un objeto propio los vértices de los grupos indicados (ojos)."""
    b = bmesh.new()
    b.from_mesh(cuerpo_me)
    capa = b.verts.layers.deform.active
    bmesh.ops.delete(b, geom=[v for v in b.verts if not any(cond_grupo(GRUPOS[g]) and w > 0.5 for g, w in v[capa].items())], context='VERTS')
    me = bpy.data.meshes.new(nombre)
    b.to_mesh(me)
    b.free()
    ob = bpy.data.objects.new(nombre, me)
    raiz.objects.link(ob)
    for n in GRUPOS:
        ob.vertex_groups.new(name=n)
    ob.parent = esqueleto
    ob.modifiers.new('Esqueleto', 'ARMATURE').object = esqueleto
    return ob


separar('Ojos', lambda g: g in ('helper-l-eye', 'helper-r-eye'))

# El cuerpo se queda solo con la piel (fuera ayudantes: dientes, lengua, pestañas, cubos...)
bm = bmesh.new()
bm.from_mesh(cuerpo_me)
capa = bm.verts.layers.deform.active
g_body = IDX['body']
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[capa].get(g_body, 0) < 0.5], context='VERTS')
bm.to_mesh(cuerpo_me)
bm.free()
cuerpo_me.shade_smooth()

# ---------------------------------------------------------------- medidas a partir del esqueleto
J = {}
for s, L in LADOS:
    h = lambda n: HUESOS[PREFIJO + L + n]
    mano_dir = (h('Hand')[1] - h('Hand')[0]).normalized()
    J[L] = {
        'hombro': h('Arm')[0], 'codo': h('ForeArm')[0], 'muneca': h('Hand')[0], 'mano': h('Hand')[1] + mano_dir * 0.12,
        'cadera': h('UpLeg')[0], 'rodilla': h('Leg')[0], 'tobillo': h('Foot')[0],
    }
JL = J['Left']
HIPS_Z = HUESOS[PREFIJO + 'Hips'][0].z
NECK_Z = HUESOS[PREFIJO + 'Neck'][0].z
SPINE2_TOP = HUESOS[PREFIJO + 'Spine2'][1].z
TOBILLO_Z = JL['tobillo'].z
HOMBRO_X = JL['hombro'].x
HEM_Z = JL['cadera'].z + 0.03
CUELLO_Z = NECK_Z + 0.03
CINTURA_Z = HIPS_Z + 0.05

# ---------------------------------------------------------------- hueso dominante y regiones


def segmento(p, a, b):
    ab = b - a
    t = clamp((p - a).dot(ab) / ab.length_squared)
    return (p - (a + ab * t)).length, t


DOMINANTE = []  # (nombre base del hueso, t) por vértice
for v in cuerpo_me.vertices:
    mejor, peso = None, 0.0
    for g in v.groups:
        n = GRUPOS[g.group]
        if n in HUESOS and g.weight > peso:
            mejor, peso = n, g.weight
    if mejor is None:
        DOMINANTE.append(('Head', 0.0))
        continue
    a, b = HUESOS[mejor]
    DOMINANTE.append((base(mejor), segmento(v.co, a, b)[1]))


# Elipse del cuello (para el escote y para no ocultar la piel que deja ver)
_pts = [v.co for v, (n, _) in zip(cuerpo_me.vertices, DOMINANTE) if n == 'Neck' and abs(v.co.z - (NECK_Z + 0.02)) < 0.015]
_xs, _ys = [p.x for p in _pts], [p.y for p in _pts]
CUELLO = ((min(_xs) + max(_xs)) / 2, (min(_ys) + max(_ys)) / 2, (max(_xs) - min(_xs)) / 2, (max(_ys) - min(_ys)) / 2)
MARGEN_ESCOTE = 0.022


def dentro_escote(co, extra=0.0):
    cx, cy, rx, ry = CUELLO
    rx, ry = rx + MARGEN_ESCOTE + extra, ry + MARGEN_ESCOTE + extra
    return co.z > NECK_Z - 0.1 and ((co.x - cx) / rx) ** 2 + ((co.y - cy) / ry) ** 2 < 1


def region(n, t, co):
    if dentro_escote(co, 0.04):
        return 0  # piel del escote: siempre visible (más ancha que la holgura de la prenda, para no ver su interior)
    b = n.replace('Left', '').replace('Right', '')
    if b in ('Spine', 'Spine1', 'Spine2', 'Shoulder'):
        return 1
    if b == 'Arm':
        return 2 if t < 0.5 else 3
    if b == 'ForeArm':
        return 4
    if b == 'Hips':
        return 5 if co.z < HIPS_Z + 0.06 else 1
    if b == 'UpLeg':
        return 6 if t < 0.5 else 7
    if b == 'Leg':
        return 8 if t < 0.6 else 9
    if b in ('Foot', 'ToeBase'):
        return 10 if co.z < TOBILLO_Z - 0.02 else 11
    return 0  # cabeza, cuello, manos y dedos: siempre visibles


attr = cuerpo_me.attributes.new('_region', 'FLOAT', 'POINT')
for v, (n, t) in zip(cuerpo_me.vertices, DOMINANTE):
    attr.data[v.index].value = float(region(n, t, v.co))

# ---------------------------------------------------------------- utilidades de prendas


def bm_cuerpo():
    b = bmesh.new()
    b.from_mesh(cuerpo_me)
    b.verts.ensure_lookup_table()
    return b


def borrar(b, cond):
    bmesh.ops.delete(b, geom=[v for v in b.verts if cond(v)], context='VERTS')


def cortar(b, co, no, filtro=lambda v: True):
    """Corta con un plano y elimina lo que queda del lado de la normal."""
    verts = [v for v in b.verts if filtro(v)]
    edges = {e for v in verts for e in v.link_edges}
    faces = {f for v in verts for f in v.link_faces}
    bmesh.ops.bisect_plane(b, geom=verts + list(edges) + list(faces), dist=1e-5,
                           plane_co=Vector(co), plane_no=Vector(no).normalized(), clear_outer=True)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')


def alisar_bordes(b, pasadas=8):
    """Suaviza los bordes cortados siguiendo el propio borde (quita dientes de sierra)."""
    for _ in range(pasadas):
        nuevas = {}
        for v in b.verts:
            if not v.is_boundary:
                continue
            vecinos = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(vecinos) == 2:
                nuevas[v] = v.co * 0.5 + (vecinos[0].co + vecinos[1].co) * 0.25
        for v, co in nuevas.items():
            v.co = co


_ARBOL = None


def separar_del_cuerpo(b, minimo):
    """Empuja hacia fuera los vértices que quedan a menos de `minimo` de la piel (o dentro)."""
    global _ARBOL
    if _ARBOL is None:
        _ARBOL = BVHTree.FromBMesh(bm_cuerpo())
    for v in b.verts:
        loc, nor, _, _ = _ARBOL.find_nearest(v.co)
        if loc is None:
            continue
        m = minimo(v.co) if callable(minimo) else minimo
        h = (v.co - loc).dot(nor)
        if h < m:
            v.co += nor * (m - h)


def holgar(b, metros, pasadas, grosor=0.004, minimo=None, ceñir=None):
    """Infla la prenda, la alisa como tela y, si se indica, garantiza una separación mínima de la piel."""
    alisar_bordes(b)
    b.normal_update()
    for v in b.verts:
        v.co += v.normal * metros
    interior = [v for v in b.verts if not v.is_boundary]
    for _ in range(pasadas):
        bmesh.ops.smooth_vert(b, verts=interior, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if minimo is not None:
        separar_del_cuerpo(b, minimo)
        bmesh.ops.smooth_vert(b, verts=[v for v in b.verts if not v.is_boundary], factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        separar_del_cuerpo(b, minimo)
    if ceñir:
        ceñir_borde(b, ceñir)
        alisar_bordes(b, 12)  # el borde ceñido queda liso, sin dientes
    if grosor:
        engrosar(b, grosor)
    b.normal_update()


def ceñir_borde(b, es_borde, holgura=0.005):
    """Pega a la piel el borde indicado (p. ej. el escote) y a medias la fila siguiente:
    la tela entra hacia el cuerpo como un cuello real y no deja ver el interior."""
    global _ARBOL
    if _ARBOL is None:
        _ARBOL = BVHTree.FromBMesh(bm_cuerpo())
    borde = [v for v in b.verts if v.is_boundary and es_borde(v.co)]
    vecinos = {e.other_vert(v) for v in borde for e in v.link_edges} - set(borde)
    for grupo, mezcla in ((borde, 1.0), (vecinos, 0.5)):
        for v in grupo:
            loc, nor, _, _ = _ARBOL.find_nearest(v.co)
            if loc is not None:
                v.co = v.co.lerp(loc + nor * holgura, mezcla)


def engrosar(b, grosor):
    """Da grosor a la tela: copia interior desplazada y bordes cosidos (más estable que Solidify)."""
    b.normal_update()
    bordes = [e for e in b.edges if e.is_boundary]
    caras = list(b.faces)
    copia = {v: b.verts.new(v.co - v.normal * grosor, v) for v in list(b.verts)}
    for f in caras:
        try:
            b.faces.new([copia[v] for v in reversed(f.verts)])
        except ValueError:
            pass
    for e in bordes:
        l = e.link_loops[0]
        a, c = l.vert, l.link_loop_next.vert
        try:
            b.faces.new((c, a, copia[a], copia[c]))
        except ValueError:
            pass


def caja(cos):
    xs, ys, zs = [c.x for c in cos], [c.y for c in cos], [c.z for c in cos]
    return (min(xs), max(xs)), (min(ys), max(ys)), (min(zs), max(zs))


def poner_uv(b, fn):
    for l in list(b.loops.layers.uv):
        b.loops.layers.uv.remove(l)
    capa = b.loops.layers.uv.new('UVMap')
    for f in b.faces:
        for l in f.loops:
            l[capa].uv = fn(l.vert.co, f.normal)


def pesar(b, hueso):
    capa = b.verts.layers.deform.verify()
    b.verts.ensure_lookup_table()
    for v in b.verts:
        v[capa].clear()
        v[capa][IDX[PREFIJO + hueso]] = 1.0


def objeto(nombre, b):
    me = bpy.data.meshes.new(nombre)
    b.to_mesh(me)
    b.free()
    me.shade_smooth()
    if '_region' in me.attributes:
        me.attributes.remove(me.attributes['_region'])
    ob = bpy.data.objects.new(nombre, me)
    raiz.objects.link(ob)
    for n in GRUPOS:
        ob.vertex_groups.new(name=n)
    ob.parent = esqueleto
    ob.modifiers.new('Esqueleto', 'ARMATURE').object = esqueleto
    return ob


def toro(rx, ry, menor, z, y=0.0, inclinar=0.0, seg=48, anillo=12):
    b = bmesh.new()
    filas = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        fila = []
        for k in range(anillo):
            c = 2 * math.pi * k / anillo
            r = 1 + menor * math.cos(c) / max(rx, ry)
            fila.append(b.verts.new((rx * r * math.cos(a), ry * r * math.sin(a), menor * math.sin(c))))
        filas.append(fila)
    for i in range(seg):
        for k in range(anillo):
            b.faces.new((filas[i][k], filas[(i + 1) % seg][k], filas[(i + 1) % seg][(k + 1) % anillo], filas[i][(k + 1) % anillo]))
    bmesh.ops.rotate(b, verts=b.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(inclinar, 3, 'X'))
    bmesh.ops.translate(b, verts=b.verts, vec=(0, y, z))
    b.normal_update()
    return b


def medida_cuello(z):
    pts = [v.co for v in cuerpo_me.vertices if abs(v.co.z - z) < 0.012 and abs(v.co.x) < 0.1]
    xs, ys = [p.x for p in pts], [p.y for p in pts]
    return (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2, (max(ys) + min(ys)) / 2


def escote(b, lados=24):
    """Abre un escote redondo: prisma elíptico alrededor del cuello, por sectores."""
    cx, cy, rx, ry = CUELLO
    rx, ry = rx + MARGEN_ESCOTE, ry + MARGEN_ESCOTE
    for k in range(lados):
        a = 2 * math.pi * k / lados
        punto = Vector((cx + rx * math.cos(a), cy + ry * math.sin(a), 0))
        normal = Vector((math.cos(a) / rx, math.sin(a) / ry, 0)).normalized()

        def sector(v, a=a):
            dif = abs((math.atan2(v.co.y - cy, v.co.x - cx) - a + math.pi) % (2 * math.pi) - math.pi)
            return dif < math.pi / lados * 1.6 and v.co.z > NECK_Z - 0.1

        cortar(b, punto, -normal, sector)  # quita lo que queda dentro del prisma


PLANO = lambda co, n: (0.6, 0.5)  # tela lisa para piezas sin foto


def dist_brazo(co, j):
    """Distancia al brazo siguiendo el codo (hombro-codo-muñeca-mano)."""
    return min(segmento(co, j['hombro'], j['codo'])[0], segmento(co, j['codo'], j['muneca'])[0], segmento(co, j['muneca'], j['mano'])[0])
es_mano = lambda n: 'Hand' in n

# ---------------------------------------------------------------- pelo rapado y ropa interior
b = bm_cuerpo()
capa = b.verts.layers.deform.active
borrar(b, lambda v: v[capa].get(IDX['scalp'], 0) < 0.5)
holgar(b, 0.0015, 0, grosor=0)  # conserva las UV de MakeHuman: la web pinta el pelo por capas
objeto('Pelo', b)

# Cejas: se pintan en la textura de piel (blender/generar_piel.py). Aquí se calcula una máscara
# en el mapa UV de MakeHuman evaluando, píxel a píxel, la forma de la ceja sobre la cara en 3D.
import numpy as np

ojos = [v.co.copy() for v in bpy.data.objects['Ojos'].data.vertices]
CEJAS = []
for s, L in LADOS:
    (ex0, ex1), (ey0, _), (_, ez1) = caja([p for p in ojos if p.x * s > 0])
    CEJAS.append((s, min(abs(ex0), abs(ex1)) - 0.004, max(abs(ex0), abs(ex1)) + 0.01, ez1, ey0))


def intensidad_ceja(P):
    """P: (N, 3) puntos de la cara -> intensidad 0..1 de la ceja."""
    out = np.zeros(len(P), np.float32)
    for s, dentro, fuera, ztop, yfront in CEJAS:
        u = (np.abs(P[:, 0]) - dentro) / (fuera - dentro)
        uc = np.clip(u, 0, 1)
        centro = ztop + 0.011 + 0.0045 * np.sin(np.pi * np.minimum(uc * 1.15, 1.0))
        medio = 0.0062 * (1 - 0.45 * uc)
        f = np.clip(1 - np.abs(P[:, 2] - centro) / medio, 0, 1) ** 0.4
        extremos = np.clip((u + 0.05) / 0.12, 0, 1) * np.clip((1.05 - u) / 0.2, 0, 1)
        valido = (P[:, 0] * s > 0) & (P[:, 1] < yfront + 0.035)
        out = np.maximum(out, np.where(valido, f * extremos, 0))
    return out


T = 2048
mascara_cejas = np.zeros((T, T), np.float32)  # fila 0 = v 0 (abajo), como los píxeles de Blender
uvs = cuerpo_me.uv_layers.active.data
verts = cuerpo_me.vertices
for poly in cuerpo_me.polygons:
    cos = [verts[i].co for i in poly.vertices]
    if max(intensidad_ceja(np.array([c[:] for c in cos], np.float32))) <= 0 and not any(
            abs(c.z - (CEJAS[0][3] + 0.012)) < 0.02 and abs(c.x) > 0.005 and c.y < CEJAS[0][4] + 0.035 for c in cos):
        continue
    luv = [uvs[li].uv.copy() for li in poly.loop_indices]
    for k in range(1, len(luv) - 1):
        tri_uv = np.array([luv[0][:], luv[k][:], luv[k + 1][:]], np.float32) * T
        tri_co = np.array([cos[0][:], cos[k][:], cos[k + 1][:]], np.float32)
        x0, y0 = np.floor(tri_uv.min(0)).astype(int)
        x1, y1 = np.ceil(tri_uv.max(0)).astype(int)
        xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, T - 1) + 1) + 0.5, np.arange(max(y0, 0), min(y1, T - 1) + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = tri_uv
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9:
            continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / det
        w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / det
        w2 = 1 - w0 - w1
        dentro_tri = (w0 >= -0.01) & (w1 >= -0.01) & (w2 >= -0.01)
        if not dentro_tri.any():
            continue
        P = w0[dentro_tri, None] * tri_co[0] + w1[dentro_tri, None] * tri_co[1] + w2[dentro_tri, None] * tri_co[2]
        filas, cols = (ys[dentro_tri] - 0.5).astype(int), (xs[dentro_tri] - 0.5).astype(int)
        mascara_cejas[filas, cols] = np.maximum(mascara_cejas[filas, cols], intensidad_ceja(P))

img = bpy.data.images.new('cejas_mascara', T, T, alpha=False)
img.pixels.foreach_set(np.dstack([mascara_cejas] * 3 + [np.ones_like(mascara_cejas)]).ravel())
img.filepath_raw = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cejas_mascara.png')
img.file_format = 'PNG'
img.save()
print('CEJAS_PIXELES', int((mascara_cejas > 0.05).sum()))

b = bm_cuerpo()
borrar(b, lambda v: DOMINANTE[v.index][0] not in ('Hips', 'LeftUpLeg', 'RightUpLeg', 'Spine'))
cortar(b, (0, 0, HIPS_Z + 0.045), (0, 0, 1))
cortar(b, (0, 0, JL['cadera'].z - 0.1), (0, 0, -1))
holgar(b, 0.005, 2, grosor=0.002)
poner_uv(b, PLANO)
objeto('Interior', b)

# ---------------------------------------------------------------- torso


def torso(tipo, larga):
    b = bm_cuerpo()
    borrar(b, lambda v: DOMINANTE[v.index][0] == 'Head' or es_mano(DOMINANTE[v.index][0]))
    cortar(b, (0, 0, HEM_Z), (0, 0, -1))
    escote(b)
    fines = {}
    for s, L in LADOS:
        j = J[L]
        if larga:
            fin, eje = j['muneca'] + (j['codo'] - j['muneca']).normalized() * 0.012, j['muneca'] - j['codo']
        else:
            fin, eje = j['hombro'].lerp(j['codo'], 0.55), j['codo'] - j['hombro']
        fines[s] = fin
        # Solo el brazo: lo que está cerca del eje hombro-mano (no el costado del tronco)
        cortar(b, fin, eje, lambda v, j=j, s=s: v.co.x * s > 0.1 and dist_brazo(v.co, j) < 0.1)
    # El cuello se ajusta al borde real de la abertura de la prenda (antes de holgar)
    borde = [v.co.copy() for v in b.verts if v.is_boundary and v.co.z > CUELLO_Z - 0.07 and abs(v.co.x) < 0.13]
    (bx0, bx1), (by0, by1), _ = caja(borde)
    zc = sum(c.z for c in borde) / len(borde)
    # El escote baja por delante: el aro se inclina igual para no dejar hueco
    delante = [c.z for c in borde if c.y < (by0 + by1) / 2 - (by1 - by0) * 0.3]
    detras = [c.z for c in borde if c.y > (by0 + by1) / 2 + (by1 - by0) * 0.3]
    caida = math.atan2(sum(detras) / len(detras) - sum(delante) / len(delante), by1 - by0) if delante and detras else 0.0
    rx, ry, cy = (bx1 - bx0) / 2 + 0.018, (by1 - by0) / 2 + 0.018, (by0 + by1) / 2
    holgura = {'camiseta': 0.014, 'polo': 0.014, 'camisa': 0.016, 'jersey': 0.018, 'sudadera': 0.024}[tipo]
    pegado = 0.012 if tipo == 'sudadera' else 0.007
    # Más separación en la cintura para quedar por encima del pantalón
    holgar(b, holgura, 8, grosor=0, minimo=lambda co: 0.022 if co.z < CINTURA_Z + 0.06 else pegado,
           ceñir=lambda co: co.z > CUELLO_Z - 0.08 and abs(co.x) < 0.13)  # el escote abraza el cuello
    (x0, x1), _, (z0, z1) = caja([v.co for v in b.verts if abs(v.co.x) <= HOMBRO_X])

    def uv(co, n):
        s = 1 if co.x > 0 else -1
        if abs(co.x) > HOMBRO_X + 0.005:
            a, e = J['Left' if s > 0 else 'Right']['hombro'], fines[s]
            t = clamp((co - a).dot(e - a) / (e - a).length_squared)
            return (0.75 + 0.25 * t, clamp((co.z - 0.8) / 0.7))
        u, v = clamp((co.x - x0) / (x1 - x0)), clamp((co.z - z0) / (z1 - z0))
        return (0.5 * u, v) if n.y < 0 else (0.5 + 0.25 * u, v)

    poner_uv(b, uv)
    objeto(f'prenda_{tipo}', b)
    if tipo == 'sudadera':
        piezas = [(toro(rx + 0.022, ry + 0.022, 0.028, zc + 0.004, cy, inclinar=caida), 'cuello')]
        zc2 = SPINE2_TOP - 0.09
        espalda = max(v.co.y for v in cuerpo_me.vertices if abs(v.co.x) < 0.05 and abs(v.co.z - zc2) < 0.02)
        cap = bmesh.new()
        bmesh.ops.create_uvsphere(cap, u_segments=32, v_segments=16, radius=1.0)
        bmesh.ops.delete(cap, geom=[v for v in cap.verts if v.co.y < -0.05], context='VERTS')
        bmesh.ops.scale(cap, vec=(0.13, 0.06, 0.11), verts=cap.verts)
        bmesh.ops.translate(cap, vec=(0, espalda + 0.012, zc2), verts=cap.verts)
        engrosar(cap, 0.004)
        cap.normal_update()
        piezas.append((cap, 'capucha'))
    else:
        piezas = []  # el escote queda con el corte limpio de la prenda
    for pieza, nombre in piezas:
        pesar(pieza, 'Spine2')
        poner_uv(pieza, PLANO)
        objeto(f'prenda_{tipo}_{nombre}', pieza)


for tipo, larga in (('sudadera', True), ('jersey', True), ('camisa', True), ('camiseta', False), ('polo', False)):
    torso(tipo, larga)

# ---------------------------------------------------------------- piernas


def piernas(tipo):
    b = bm_cuerpo()
    borrar(b, lambda v: DOMINANTE[v.index][0] == 'Head' or DOMINANTE[v.index][0].endswith(('Arm', 'Shoulder')) or es_mano(DOMINANTE[v.index][0]))
    cortar(b, (0, 0, CINTURA_Z), (0, 0, 1))
    bajo = (JL['cadera'].z + JL['rodilla'].z) / 2 - 0.04 if tipo == 'corto' else TOBILLO_Z - 0.01
    cortar(b, (0, 0, bajo), (0, 0, -1))
    # En el bajo, el pantalón cae por fuera de la zapatilla
    holgar(b, 0.012 if tipo == 'pantalon' else 0.014, 5, grosor=0, minimo=lambda co: 0.024 if co.z < TOBILLO_Z + 0.1 else 0.006)
    (x0, x1), _, (z0, z1) = caja([v.co for v in b.verts])

    def uv(co, n):
        u, v = clamp((co.x - x0) / (x1 - x0)), clamp((co.z - z0) / (z1 - z0))
        return (0.5 * u, v) if n.y < 0 else (0.5 + 0.25 * u, v)

    poner_uv(b, uv)
    objeto(f'prenda_{tipo}', b)


piernas('pantalon')
piernas('corto')

# Falda: cono rígido unido a la cadera
pts = [v.co for v in cuerpo_me.vertices if abs(v.co.z - (HIPS_Z + 0.02)) < 0.03 and abs(v.co.x) < 0.25]
ancho = max(abs(p.x) for p in pts) + 0.02
fy0, fy1 = min(p.y for p in pts), max(p.y for p in pts)
fondo = (fy1 - fy0) / 2 + 0.02
arriba, abajo = CINTURA_Z, JL['rodilla'].z + 0.06
b = bmesh.new()
bmesh.ops.create_cone(b, cap_ends=False, cap_tris=False, segments=64, radius1=ancho * 1.55, radius2=ancho, depth=arriba - abajo)
bmesh.ops.subdivide_edges(b, edges=[e for e in b.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.01], cuts=6, use_grid_fill=True)
bmesh.ops.scale(b, vec=(1, fondo / ancho, 1), verts=b.verts)
bmesh.ops.translate(b, vec=(0, (fy0 + fy1) / 2, (arriba + abajo) / 2), verts=b.verts)
engrosar(b, 0.004)
b.normal_update()
pesar(b, 'Hips')
(fx0, fx1), _, (fz0, fz1) = caja([v.co for v in b.verts])


def uv_falda(co, n):
    u, v = clamp((co.x - fx0) / (fx1 - fx0)), clamp((co.z - fz0) / (fz1 - fz0))
    return (0.5 * u, v) if n.y < 0 else (0.5 + 0.25 * u, v)


poner_uv(b, uv_falda)
objeto('prenda_falda', b)

# ---------------------------------------------------------------- calzado
CANA = {'zapatos': TOBILLO_Z - 0.008, 'zapatillas': TOBILLO_Z + 0.05, 'botas': JL['rodilla'].z * 0.62}


def calzado(tipo):
    b = bm_cuerpo()
    borrar(b, lambda v: not (DOMINANTE[v.index][0].endswith(('Foot', 'ToeBase', 'Leg')) and not DOMINANTE[v.index][0].endswith('UpLeg')))
    cortar(b, (0, 0, CANA[tipo]), (0, 0, 1))
    holgar(b, 0.017, 4, grosor=0.003)  # más volumen: forma de zapato, no de calcetín
    _, (y0, y1), (_, z1) = caja([v.co for v in b.verts])

    def uv(co, n):
        if abs(n.x) > 0.4:  # laterales: la foto de perfil, puntera a la derecha
            return (0.5 * clamp((y1 - co.y) / (y1 - y0)), clamp((co.z + 0.02) / (z1 + 0.02)))
        return (0.6, clamp(co.z / z1))

    poner_uv(b, uv)
    objeto(f'prenda_{tipo}', b)

    for s, L in LADOS:
        pie = [v.co for v in cuerpo_me.vertices if v.co.x * s > 0.02 and DOMINANTE[v.index][0] in (L + 'Foot', L + 'ToeBase')]
        (px0, px1), (py0, py1), (pz0, _) = caja(pie)
        suela = bmesh.new()
        bmesh.ops.create_cube(suela, size=1.0)
        bmesh.ops.bevel(suela, geom=list(suela.edges), offset=0.35, offset_type='OFFSET', segments=3, profile=0.5, affect='EDGES')
        bmesh.ops.scale(suela, vec=(px1 - px0 + 0.045, py1 - py0 + 0.05, 0.034), verts=suela.verts)
        bmesh.ops.translate(suela, vec=((px0 + px1) / 2, (py0 + py1) / 2, pz0 + 0.007), verts=suela.verts)
        suela.normal_update()
        pesar(suela, L + 'Foot')
        poner_uv(suela, PLANO)
        objeto(f'prenda_{tipo}_suela{L}', suela)


for t in ('zapatillas', 'zapatos', 'botas'):
    calzado(t)

# ---------------------------------------------------------------- animación de reposo
escena.render.fps = 30
escena.frame_start, escena.frame_end = 1, 121
esqueleto.animation_data_create()
accion = bpy.data.actions.new('idle')
esqueleto.animation_data.action = accion
pb = esqueleto.pose.bones
P = lambda n: pb[PREFIJO + n]
for p in pb:
    p.rotation_mode = 'XYZ'
RESPIRA = [0, 1, 0, 1, 0]
for k, f in enumerate((1, 31, 61, 91, 121)):
    r, ola = RESPIRA[k], math.sin(k * math.pi / 2)
    P('Spine1').rotation_euler = (-0.025 * r, 0, 0)
    P('Spine2').rotation_euler = (-0.02 * r, 0, 0)
    P('Head').rotation_euler = (0.02 * r, 0.04 * ola, 0)
    P('Hips').location = (0.006 * ola, 0, 0)
    for s, L in LADOS:
        P(L + 'Arm').rotation_euler = (0, 0, 0.025 * r * s)
        P(L + 'ForeArm').rotation_euler = (0.03 * r, 0, 0)
    for n in ('Spine1', 'Spine2', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'):
        P(n).keyframe_insert('rotation_euler', frame=f)
    P('Hips').keyframe_insert('location', frame=f)
escena.frame_set(1)

# ---------------------------------------------------------------- previas (opcional)
if PREVIAS:
    os.makedirs(PREVIAS, exist_ok=True)
    escena.render.engine = 'BLENDER_WORKBENCH'
    escena.display.shading.light = 'STUDIO'
    escena.display.shading.color_type = 'RANDOM'
    escena.render.resolution_x, escena.render.resolution_y = 500, 750
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    raiz.objects.link(cam)
    escena.camera = cam
    cam.data.lens = 50
    mallas = [o for o in raiz.objects if o.type == 'MESH']
    conjuntos = {
        'cuerpo': [],
        'sudadera': ['sudadera', 'pantalon', 'zapatillas'],
        'camisa': ['camisa', 'falda', 'botas'],
        'camiseta': ['camiseta', 'corto', 'zapatos'],
    }
    for nombre, tipos in conjuntos.items():
        for o in mallas:
            o.hide_render = o.name.startswith('prenda_') and not any(o.name.startswith(f'prenda_{t}') for t in tipos)
        for vista, pos in (('frente', (0.9, -4.2, 1.1)), ('espalda', (-0.9, 4.2, 1.1)), ('cara', (0.25, -1.1, 1.55))):
            if vista == 'cara' and nombre != 'cuerpo':
                continue
            cam.location = pos
            objetivo = Vector((0, 0, 1.52 if vista == 'cara' else 0.9))
            cam.rotation_euler = (objetivo - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
            escena.render.filepath = os.path.join(PREVIAS, f'{nombre}_{vista}.png')
            bpy.ops.render.render(write_still=True)
    for o in mallas:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)

# ---------------------------------------------------------------- exportar
for o in list(raiz.objects):
    if o.type not in ('MESH', 'ARMATURE'):
        bpy.data.objects.remove(o, do_unlink=True)
os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=SALIDA, export_format='GLB', use_selection=False,
    export_yup=True, export_texcoords=True, export_normals=True, export_attributes=True,
    export_materials='NONE', export_skins=True, export_animations=True, export_animation_mode='ACTIONS',
    export_extras=False,
)
print('OBJETOS', sorted(o.name for o in raiz.objects))
print('VERTICES_CUERPO', len(cuerpo_me.vertices), 'ALTURA', round(max(v.co.z for v in cuerpo_me.vertices), 3))
print('GLB', SALIDA, os.path.getsize(SALIDA))
