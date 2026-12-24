"""Piezas 3D de "El faro que respira": mar, leviatán, pesquero, niebla. Todo procedural, sin recursos ajenos."""
import math

import bpy
import numpy as np
from mathutils import Vector
from skimage.measure import marching_cubes

OJO = Vector((0, -20.0, 7.4))  # centro del ojo en el espacio de la criatura
R_OJO = 4.6


# ---------- materiales ----------
class Nodos:
    """Atajo para montar materiales con niebla por distancia (mucho más barata que un volumen)."""

    def __init__(self, nombre):
        self.m = bpy.data.materials.new(nombre)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()

    def n(self, tipo, **k):
        x = self.t.nodes.new("ShaderNode" + tipo)
        for a, v in k.items():
            if a.startswith("_"):
                setattr(x, a[1:], v)
            else:
                x.inputs[a.replace("__", " ")].default_value = v
        return x

    def u(self, a, b):
        self.t.links.new(a, b)

    def mate(self, op, a, b=None, c=None):
        x = self.n("Math", _operation=op)
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            else:
                self.u(v, x.inputs[i])
        return x.outputs[0]

    def fin(self, sombreador, amb):
        """Mezcla con la niebla: 1 - exp(-densidad * distancia)."""
        d = self.n("CameraData").outputs["View Distance"]
        f = self.mate("SUBTRACT", 1, self.mate("EXPONENT", self.mate("MULTIPLY", d, -amb["densidad"])))
        e = self.n("Emission", Color=(*amb["niebla"], 1), Strength=1)
        x = self.n("MixShader")
        self.u(f, x.inputs[0])
        self.u(sombreador, x.inputs[1])
        self.u(e.outputs[0], x.inputs[2])
        o = self.n("OutputMaterial")
        self.u(x.outputs[0], o.inputs[0])
        return self.m


def m_agua(amb, debajo=False):
    k = Nodos("agua")
    if debajo:  # la superficie vista desde abajo: claridad tenue rota por las olas
        g = k.n("NewGeometry")
        s = k.n("SeparateXYZ")
        k.u(g.outputs["Normal"], s.inputs[0])
        v = k.mate("POWER", k.mate("ABSOLUTE", s.outputs[2]), 14)
        e = k.n("Emission", Color=(.045, .11, .12, 1))
        k.u(k.mate("MULTIPLY", v, .30), e.inputs[1])
        return k.fin(e.outputs[0], amb)
    b = k.n("BsdfPrincipled", Roughness=.07, IOR=1.33)
    b.inputs["Base Color"].default_value = (.0015, .0035, .0055, 1)
    r = k.n("TexNoise", Scale=1.7, Detail=5, Roughness=.62)
    p = k.n("Bump", Strength=.35, Distance=.12)
    c = k.n("TexCoord")
    k.u(c.outputs["Object"], r.inputs["Vector"])
    k.u(r.outputs[0], p.inputs["Height"])
    k.u(p.outputs[0], b.inputs["Normal"])
    return k.fin(b.outputs[0], amb)


def m_piel(amb):
    k = Nodos("piel")
    c = k.n("TexCoord").outputs["Object"]
    b = k.n("BsdfPrincipled", Roughness=.32)
    grande = k.n("TexNoise", Scale=.22, Detail=9, Roughness=.68)
    fino = k.n("TexNoise", Scale=2.4, Detail=8, Roughness=.7)
    lapas = k.n("TexVoronoi", Scale=1.15, _feature="F1")
    for x in (grande, fino, lapas):
        k.u(c, x.inputs["Vector"])
    ramp = k.n("ValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .38, .68
    ramp.color_ramp.elements[0].color = (.006, .008, .010, 1)
    ramp.color_ramp.elements[1].color = (.055, .062, .062, 1)
    k.u(grande.outputs[0], ramp.inputs[0])
    k.u(ramp.outputs[0], b.inputs["Base Color"])
    # solo hay lapas donde el ruido grande es alto
    bulto = k.mate("MULTIPLY", k.mate("SMOOTH_MIN", lapas.outputs["Distance"], .45, .2),
                   k.mate("MULTIPLY", k.mate("SUBTRACT", grande.outputs[0], .5), -7))
    alt = k.mate("ADD", k.mate("MULTIPLY", fino.outputs[0], .55), k.mate("ADD", bulto, k.mate("MULTIPLY", grande.outputs[0], 1.6)))
    p = k.n("Bump", Strength=.9, Distance=.75)
    k.u(alt, p.inputs["Height"])
    k.u(p.outputs[0], b.inputs["Normal"])
    rug = k.mate("ADD", k.mate("MULTIPLY", fino.outputs[0], .5), .08)
    k.u(rug, b.inputs["Roughness"])
    return k.fin(b.outputs[0], amb)


def m_simple(nombre, color, rug, amb, emision=0):
    k = Nodos(nombre)
    if emision:
        return k.fin(k.n("Emission", Color=(*color, 1), Strength=emision).outputs[0], amb)
    b = k.n("BsdfPrincipled", Roughness=rug)
    b.inputs["Base Color"].default_value = (*color, 1)
    r = k.n("TexNoise", Scale=6, Detail=6)
    k.u(k.n("TexCoord").outputs["Object"], r.inputs["Vector"])
    p = k.n("Bump", Strength=.35, Distance=.05)
    k.u(r.outputs[0], p.inputs["Height"])
    k.u(p.outputs[0], b.inputs["Normal"])
    return k.fin(b.outputs[0], amb)


def m_hueso(amb):
    """Diente manchado: vetas oscuras a lo largo y brillo húmedo."""
    k = Nodos("hueso")
    mp = k.n("Mapping")
    mp.inputs["Scale"].default_value = (2.2, 2.2, .35)
    k.u(k.n("TexCoord").outputs["Object"], mp.inputs[0])
    r = k.n("TexNoise", Scale=1.6, Detail=7, Roughness=.7)
    k.u(mp.outputs[0], r.inputs["Vector"])
    c = k.n("ValToRGB")
    e = c.color_ramp.elements
    e[0].position, e[0].color = .36, (.010, .009, .006, 1)
    e[1].position, e[1].color = .66, (.12, .115, .085, 1)
    k.u(r.outputs[0], c.inputs[0])
    b = k.n("BsdfPrincipled", Roughness=.16)
    k.u(c.outputs[0], b.inputs["Base Color"])
    p = k.n("Bump", Strength=.4, Distance=.12)
    k.u(r.outputs[0], p.inputs["Height"])
    k.u(p.outputs[0], b.inputs["Normal"])
    return k.fin(b.outputs[0], amb)


def m_ojo(amb):
    """Globo lechoso con pupila vertical. Devuelve el material y las entradas que se animan."""
    k = Nodos("ojo")
    c = k.n("TexCoord").outputs["Object"]
    s = k.n("SeparateXYZ")
    k.u(c, s.inputs[0])
    x, y, z = s.outputs
    ancho = k.n("Value")
    ancho.outputs[0].default_value = .22
    brillo = k.n("Value")
    brillo.outputs[0].default_value = 3
    # pupila: elipse alta y estrecha
    d = k.mate("SQRT", k.mate("ADD", k.mate("POWER", k.mate("DIVIDE", x, ancho.outputs[0]), 2),
                              k.mate("POWER", k.mate("DIVIDE", z, .62), 2)))
    pup = k.n("MapRange", _interpolation_type="SMOOTHSTEP")
    k.u(d, pup.inputs[0])
    pup.inputs[1].default_value, pup.inputs[2].default_value = .82, 1.12
    r = k.mate("SQRT", k.mate("ADD", k.mate("POWER", x, 2), k.mate("POWER", z, 2)))
    # fibras radiales del iris
    ang = k.mate("ARCTAN2", z, x)
    com = k.n("CombineXYZ")
    k.u(k.mate("MULTIPLY", k.mate("COSINE", ang), 7), com.inputs[0])
    k.u(k.mate("MULTIPLY", k.mate("SINE", ang), 7), com.inputs[1])
    k.u(k.mate("MULTIPLY", r, 1.4), com.inputs[2])
    fib = k.n("TexNoise", Scale=2.2, Detail=8, Roughness=.7)
    k.u(com.outputs[0], fib.inputs["Vector"])
    borde = k.n("MapRange", _interpolation_type="SMOOTHSTEP")
    k.u(r, borde.inputs[0])
    borde.inputs[1].default_value, borde.inputs[2].default_value = .97, .30
    luz = k.mate("MULTIPLY", k.mate("MULTIPLY", pup.outputs[0], k.mate("ADD", k.mate("MULTIPLY", k.mate("POWER", fib.outputs[0], 3.5), 3.2), .05)),
                 k.mate("ADD", k.mate("MULTIPLY", borde.outputs[0], .95), .05))
    e = k.n("Emission", Color=(.70, .88, 1, 1))
    k.u(k.mate("MULTIPLY", luz, k.mate("MULTIPLY", brillo.outputs[0], 3)), e.inputs[1])
    g = k.n("BsdfPrincipled", Roughness=.04)
    g.inputs["Base Color"].default_value = (.01, .012, .015, 1)
    a = k.n("AddShader")
    k.u(e.outputs[0], a.inputs[0])
    k.u(g.outputs[0], a.inputs[1])
    return k.fin(a.outputs[0], amb), ancho.outputs[0], brillo.outputs[0]


def m_halo(fuerza, color=(.55, .75, 1), caida=5.0):
    """Resplandor en la niebla: disco que solo suma luz."""
    k = Nodos("halo")
    c = k.n("TexCoord").outputs["Object"]
    r = k.n("VectorMath", _operation="LENGTH")
    k.u(c, r.inputs[0])
    v = k.mate("MULTIPLY", k.mate("EXPONENT", k.mate("MULTIPLY", r.outputs["Value"], -caida)),
               k.mate("MAXIMUM", k.mate("SUBTRACT", 1, r.outputs["Value"]), 0))
    val = k.n("Value")
    val.outputs[0].default_value = fuerza
    e = k.n("Emission", Color=(*color, 1))
    k.u(k.mate("MULTIPLY", v, val.outputs[0]), e.inputs[1])
    a = k.n("AddShader")
    k.u(e.outputs[0], a.inputs[0])
    k.u(k.n("BsdfTransparent").outputs[0], a.inputs[1])
    o = k.n("OutputMaterial")
    k.u(a.outputs[0], o.inputs[0])
    return k.m, val.outputs[0]


# ---------- mallas ----------
def objeto(nombre, v, f, mat, padre=None, suave=True):
    me = bpy.data.meshes.new(nombre)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
    me.materials.append(mat)
    if suave:
        me.shade_smooth()
    o = bpy.data.objects.new(nombre, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = padre
    return o


def vacio(nombre):
    o = bpy.data.objects.new(nombre, None)
    bpy.context.scene.collection.objects.link(o)
    return o


def ruido3(forma, celda, rng):
    """Ruido suave: rejilla aleatoria ampliada con interpolación cúbica."""
    from scipy.ndimage import zoom
    peq = rng.standard_normal([max(4, int(n / celda) + 3) for n in forma])
    g = zoom(peq, [(n + 2 * celda) / p for n, p in zip(forma, peq.shape)], order=3)
    return g[:forma[0], :forma[1], :forma[2]]


def suma(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def resta(a, b, k):
    return -suma(-a, b, k)


def leviatan(amb, boca=.3, paso=.5, semilla=5):
    """Cabeza y cuello por distancia con signo. Mira hacia -Y; el agua del 'islote' queda en z≈2."""
    rng = np.random.default_rng(semilla)
    lo, hi = np.array([-30, -46, -95]), np.array([30, 62, 24])
    X, Y, Z = np.meshgrid(*[np.arange(a, b, paso, dtype=np.float32) for a, b in zip(lo, hi)], indexing="ij")

    def elip(c, r, giro=0):
        y, z = Y - c[1], Z - c[2]
        cs, sn = math.cos(giro), math.sin(giro)
        y, z = y * cs + z * sn, -y * sn + z * cs
        q = np.sqrt(((X - c[0]) / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        return (q - 1) * min(r)

    d = elip((0, 2, -1), (20, 28, 12))
    d = suma(d, elip((0, -19, -4), (14.5, 18, 7.5), .10), 5)
    d = suma(d, elip((0, -9, 6), (14, 14.5, 9), .1), 5)  # frente que abraza el ojo
    for s in (-1, 1):  # pómulos y crestas de las cejas
        d = suma(d, elip((s * 13, -8, -3), (7, 16, 8)), 4)
        d = suma(d, elip((s * 6.6, -18.5, 8.6), (3.0, 6.5, 5.2), .2), 2.2)
    d = suma(d, elip((0, -16.5, 13.4), (7.2, 7.5, 2.8), .28), 2.4)
    d = suma(d, elip((0, -23, 1.8), (6.5, 5, 2.2), .2), 2.4)
    # cuello: cadena de esferas que baja hacia lo hondo
    for t in np.linspace(0, 1, 26):
        c = (4 * math.sin(3 * t), 18 + 26 * math.sin(t * 1.5), -8 - 95 * t)
        d = suma(d, np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - (15.5 - 2 * t), 3)
    # agujas de roca en la coronilla: es lo que se ve como islote
    for _ in range(26):
        a, r = rng.uniform(0, 6.28), rng.uniform(.1, 1)
        cx, cy = 15 * r * math.cos(a), 5 + 19 * r * math.sin(a)
        h = rng.uniform(2.5, 8.5) * (1.1 - .6 * r)
        d = suma(d, elip((cx, cy, 9.5 - 5 * r * r), (rng.uniform(1.6, 3.8), rng.uniform(1.6, 4), h), rng.uniform(-.25, .25)), 1.3)
    # boca
    d = resta(d, elip((0, -26, -13.5 - 3 * boca), (13.8, 21, 3.4 + 6 * boca), .06), 1.2)
    mand = elip((0, -17, -20 - 9 * boca), (14.8, 21.5, 7.2), .10 + .42 * boca)
    mand = resta(mand, elip((0, -21, -15.5 - 9 * boca), (11.4, 18, 3.6), .10 + .42 * boca), 1)
    d = suma(d, mand, 2.2)
    for s in (-1, 1):  # articulación de la mandíbula
        d = suma(d, elip((s * 12.5, 1, -14 - 2 * boca), (4.6, 7, 10)), 3.5)
    d = resta(d, np.sqrt(X ** 2 + (Y - OJO.y) ** 2 + (Z - OJO.z) ** 2) - R_OJO * 1.04, .8)
    # piel: pliegues grandes y rugosidad de roca
    d = d + ruido3(X.shape, 14 / paso * .5, rng) * .6 + np.abs(ruido3(X.shape, 6 / paso * .5, rng)) * .42 + ruido3(X.shape, 2.6 / paso * .5, rng) * .16
    from scipy.ndimage import label
    trozos, _ = label(d < 0)  # fuera los pedazos sueltos
    d = np.where((d < 0) & (trozos != np.bincount(trozos.ravel())[1:].argmax() + 1), .3, d)
    v, f, _, _ = marching_cubes(d, 0, spacing=(paso,) * 3)
    raiz = vacio("leviatan")
    piel = m_piel(amb)
    objeto("piel", v + lo, f[:, ::-1], piel, raiz)

    # dientes de aguja, curvos y desiguales
    V, F = [], []
    for arriba in (True, False):
        for a in np.linspace(-1.38, 1.38, 46 if arriba else 40):
            a += rng.normal(0, .035)
            largo = 1.8 + 7.2 * rng.random() ** 1.9 + (2.5 if abs(abs(a) - .42) < .07 else 0)
            rad = .24 + .052 * largo
            if arriba:
                base = Vector((12.9 * math.sin(a), -19 - 16.2 * math.cos(a), -9.0 - .6 * math.cos(a)))
                eje = Vector((-.10 * math.sin(a), .16, -1)).normalized()
            else:
                an = .10 + .42 * boca
                q = Vector((0, -19.3 * math.cos(a), 1.6))
                base = Vector((13.0 * math.sin(a), -17 + q.y * math.cos(an) - q.z * math.sin(an), -20 - 9 * boca + q.y * math.sin(an) + q.z * math.cos(an)))
                eje = Vector((-.08 * math.sin(a), .12, 1)).normalized()
            eje = (eje + Vector(rng.normal(0, .09, 3))).normalized()
            # La raíz busca carne: desde el hueco de la boca hacia arriba o abajo, lo más al borde que se pueda.
            ancho, medio, base = 13.3, -13.5 - 3 * boca, None
            for q in np.arange(1.12, .6, -.03):
                x, y = q * ancho * math.sin(a), -19 - q * 17 * math.cos(a)
                for h in np.arange(.4, 13, .25):
                    z = medio + (h if arriba else -h - 1.5 * boca)
                    i, j, k = (int(round((v - lo[n]) / paso)) for n, v in enumerate((x, y, z)))
                    if d[i, j, k] < -.45:
                        base = Vector((x, y, z))
                        break
                if base:
                    break
            if base is None:
                continue
            largo *= .9
            curva = Vector((-.25 * math.sin(a), .9, 0)) * rng.uniform(.1, .3)
            lado = eje.orthogonal().normalized()
            otro = eje.cross(lado)
            n0 = len(V)
            for i in range(9):
                t = i / 8
                c = base + eje * (largo * t) + curva * (largo * t * t)
                for j in range(10):
                    w = j / 10 * 6.283
                    V.append(c + (lado * math.cos(w) + otro * math.sin(w)) * rad * (1 - t) ** .75)
            for i in range(8):
                for j in range(10):
                    F.append([n0 + i * 10 + j, n0 + i * 10 + (j + 1) % 10, n0 + i * 10 + 10 + (j + 1) % 10, n0 + i * 10 + 10 + j])
    dientes = objeto("dientes", V, F, m_hueso(amb), raiz)

    # ojo y párpados
    mo, ancho, brillo = m_ojo(amb)
    v, f = esfera(64, 48)
    ojo = objeto("ojo", v, f, mo, raiz)
    ojo.location, ojo.scale = OJO, (R_OJO,) * 3
    v, f = esfera(48, 40, media=True)
    parp = []
    for s in (1, -1):
        p = objeto("parpado", [(x, y, z * s) for x, y, z in v], f if s > 0 else [q[::-1] for q in f], piel, raiz)
        p.location, p.scale = OJO, (R_OJO * 1.05,) * 3
        p.modifiers.new("g", "SOLIDIFY").thickness = .07
        parp.append(p)
    return dict(raiz=raiz, ojo=ojo, dientes=dientes, parpados=parp, pupila=ancho, brillo=brillo)


def abrir(cri, t):
    """0 cerrado, 1 abierto: los párpados giran hacia arriba y hacia abajo."""
    cri["parpados"][0].rotation_euler.x = -math.radians(4 + 62 * t)
    cri["parpados"][1].rotation_euler.x = math.radians(4 + 50 * t)


def esfera(n, m, media=False):
    V = [(math.cos(2 * math.pi * i / n) * math.sin(b), math.sin(2 * math.pi * i / n) * math.sin(b), math.cos(b))
         for b in np.linspace(1e-3, math.pi / 2 if media else math.pi - 1e-3, m) for i in range(n)]
    F = [(j * n + i, j * n + n + i, j * n + n + (i + 1) % n, j * n + (i + 1) % n) for j in range(m - 1) for i in range(n)]
    return V, F


def pesquero(amb):
    """Barco de 9 m, proa hacia +Y."""
    raiz = vacio("barco")
    mad = m_simple("madera", (.045, .035, .028), .5, amb)
    cas = m_simple("casco", (.03, .045, .05), .45, amb)
    V, F, n, L = [], [], 9, 24
    for i in range(L):
        t = i / (L - 1)
        y = -4.5 + 9.4 * t
        manga = 1.55 * (1 - max(0, (t - .45) / .55) ** 2.4) * (.8 + .2 * min(1, t * 4))
        borda, quilla = .95 + .9 * max(0, t - .35) ** 1.6 * 1.6, -.75 + .9 * max(0, t - .8) * 2
        for j in range(n):
            a = j / (n - 1)
            s = -1 + 2 * a
            V.append((manga * math.copysign(abs(s) ** .55, s), y, quilla + (borda - quilla) * abs(s) ** 2.1))
    for i in range(L - 1):
        for j in range(n - 1):
            F.append((i * n + j, i * n + j + 1, i * n + n + j + 1, i * n + n + j))
    F.append(tuple(range(n)))
    c = objeto("casco", V, F, cas, raiz)
    c.modifiers.new("g", "SOLIDIFY").thickness = .09

    def caja(x, y, z, a, b, h, mat=mad):
        v = [(x + i * a / 2, y + j * b / 2, z + k * h) for k in (0, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        return objeto("caja", v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, raiz, False)
    caja(0, 0, .3, 2.4, 8, .06)
    caja(0, -1.6, .35, 1.7, 2.2, 1.9)
    caja(0, -1.6, 2.25, 2.0, 2.6, .1)
    luz_c = m_simple("ventana", (1, .55, .2), .5, amb, 1.6)
    caja(0, -.49, 1.35, 1.2, .03, .5, luz_c)
    caja(.86, -1.5, 1.35, .03, 1.1, .45, luz_c)
    caja(-.86, -1.5, 1.35, .03, 1.1, .45, luz_c)
    caja(0, -2.4, .4, .12, .12, 5.2)
    caja(0, 2.6, .5, .1, .1, 2.4)
    for x0, y0, z0 in ((0, 4.6, 1.75), (1.4, -3.6, 1.1), (-1.4, -3.6, 1.1)):  # cabos desde el mástil
        a, b, g = Vector((0, -2.4, 5.5)), Vector((x0, y0, z0)), .018
        q = [p + Vector(d) for p in (a, b) for d in ((-g, 0, -g), (g, 0, -g), (g, 0, g), (-g, 0, g))]
        objeto("cabo", q, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)], mad, raiz, False)
    v, f = esfera(16, 12)
    farol = objeto("farol", [(x * .17, 2.6 + y * .17, 2.95 + z * .22) for x, y, z in v], f, m_simple("llama", (1, .5, .16), .5, amb, 26), raiz)
    luz = bpy.data.lights.new("farol", "POINT")
    luz.energy, luz.color, luz.shadow_soft_size = 420, (1, .56, .24), .2
    lo = bpy.data.objects.new("luz_farol", luz)
    lo.location = (0, 2.6, 3.3)
    lo.parent = raiz
    bpy.context.scene.collection.objects.link(lo)
    return dict(raiz=raiz, luz=luz, farol=farol)


def mar(amb, debajo=False, tam=70, res=16, altura=1.0, viento=12, picado=1.15, rep=4):
    me = bpy.data.meshes.new("mar")
    o = bpy.data.objects.new("mar", me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new("O", "OCEAN")
    m.geometry_mode = "GENERATE"
    m.spatial_size, m.resolution, m.viewport_resolution = tam, res, res
    m.repeat_x, m.repeat_y = (3 if debajo or rep % 2 else 2), rep
    m.wave_scale, m.choppiness, m.wind_velocity, m.wave_scale_min, m.random_seed = altura, picado, viento, .05, 3
    # El generador crea la malla desde su origen: se centra en X y se deja algo detrás de la cámara.
    o.location = (-tam * (m.repeat_x - 1) / 2, -tam, 0)
    me.materials.append(m_agua(amb, debajo))
    return o, m


def nivel(mar_o, x, y):
    """Altura del agua en un punto (para que el barco y la cámara floten de verdad)."""
    ev = mar_o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    ok, p, _, _ = ev.ray_cast(mar_o.matrix_world.inverted() @ Vector((x, y, 60)), Vector((0, 0, -1)))
    return (mar_o.matrix_world @ p).z if ok else 0.0


def disco_halo(pos, radio, fuerza, **k):
    mat, val = m_halo(fuerza, **k)
    o = objeto("halo", [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [(0, 1, 2, 3)], mat, None, False)
    o.location, o.scale = pos, (radio,) * 3
    o.visible_shadow = False
    return o, val


def mirar(o, a):
    o.rotation_euler = (Vector(a) - o.location).to_track_quat("-Z", "Y").to_euler()


def cortinas(cri, amb, n=60, semilla=2):
    """Agua que cae de la criatura al emerger: tiras finas con ruido que corre hacia abajo."""
    rng = np.random.default_rng(semilla)
    k = Nodos("cascada")
    c = k.n("TexCoord")
    mp = k.n("Mapping")
    mp.inputs["Scale"].default_value = (1.6, 1.6, .16)
    k.u(c.outputs["Object"], mp.inputs[0])
    r = k.n("TexNoise", Scale=1.5, Detail=7, Roughness=.7)
    k.u(mp.outputs[0], r.inputs["Vector"])
    uv = k.n("SeparateXYZ")
    k.u(c.outputs["Generated"], uv.inputs[0])
    a = k.mate("MULTIPLY", k.mate("MAXIMUM", k.mate("SUBTRACT", r.outputs[0], .52), 0), 2.6)
    b = k.n("BsdfDiffuse", Color=(.30, .36, .40, 1))
    x = k.n("MixShader")
    k.u(a, x.inputs[0])
    k.u(k.n("BsdfTransparent").outputs[0], x.inputs[1])
    k.u(b.outputs[0], x.inputs[2])
    k.fin(x.outputs[0], amb)
    # la niebla no debe pintar las zonas transparentes: se usa la salida sin mezclar
    sal = [q for q in k.t.nodes if q.type == "OUTPUT_MATERIAL"][0]
    k.u(x.outputs[0], sal.inputs[0])
    V, F = [], []
    for _ in range(n):
        an = rng.uniform(-1.5, 1.5)
        frente = rng.random() < .45
        p = Vector((15.5 * math.sin(an), -17 - 17 * math.cos(an), rng.uniform(-31, -27))) if frente else \
            Vector((rng.choice([-1, 1]) * rng.uniform(17, 21), rng.uniform(-16, 14), rng.uniform(-9, 0)))
        w, h, g = rng.uniform(.5, 2.6), rng.uniform(26, 60), rng.uniform(-.7, .7)
        n0 = len(V)
        for i in range(9):
            t = i / 8
            for s in (-1, 1):
                V.append(p + Vector((s * w * (1 + .7 * t) * math.cos(g), s * w * math.sin(g) - 2.5 * t, -h * t)))
        F += [(n0 + 2 * i, n0 + 2 * i + 1, n0 + 2 * i + 3, n0 + 2 * i + 2) for i in range(8)]
    o = objeto("cascadas", V, F, k.m, cri["raiz"])
    return o, mp
