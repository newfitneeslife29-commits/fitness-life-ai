"""Las siete tomas. Uso: python escenas.py CARPETA TOMA [--ancho 608] [--de 0 --a N --salto 1] [--muestras 20]

Los cortes caen en las pausas de la canción de referencia (6, 13,1 y 20,5 s) para poder ponerla en la app.
"""
import argparse
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector

import mundo as w

FPS = 24
DUR = {1: 3.0, 2: 3.0, 3: 3.6, 4: 3.5, 5: 2.9, 6: 4.5, 7: 5.9}
NIEBLA = dict(aire=(.0075, .0125, .021), agua=(.0007, .0030, .0036))
OLA = .85


def suave(a, b, t):
    t = min(1, max(0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def cielo(amb, debajo):
    k = bpy.data.worlds.new("cielo")
    bpy.context.scene.world = k
    k.use_nodes = True
    t = k.node_tree
    fondo = t.nodes["Background"]
    if debajo:
        fondo.inputs[0].default_value = (*amb["niebla"], 1)
        return
    n = lambda x, **p: t.nodes.new("ShaderNode" + x)
    c, s, r, m, mul = n("TexCoord"), n("SeparateXYZ"), n("TexNoise"), n("Mapping"), n("MixRGB")
    m.inputs["Scale"].default_value = (1.4, 1.4, 4.5)
    r.inputs["Scale"].default_value, r.inputs["Detail"].default_value, r.inputs["Roughness"].default_value = 1.6, 8, .6
    g, nub = n("ValToRGB"), n("ValToRGB")
    e = g.color_ramp.elements
    e[0].position, e[0].color = 0, (*amb["niebla"], 1)
    e[1].position, e[1].color = .55, (.0035, .0075, .017, 1)
    x = e.new(.16)
    x.color = (.0085, .0155, .029, 1)
    nub.color_ramp.elements[0].position, nub.color_ramp.elements[0].color = .36, (.32, .34, .38, 1)
    nub.color_ramp.elements[1].position, nub.color_ramp.elements[1].color = .68, (1.7, 1.7, 1.65, 1)
    mul.blend_type, mul.inputs[0].default_value = "MULTIPLY", 1
    u = t.links.new
    u(c.outputs["Generated"], s.inputs[0]); u(s.outputs[2], g.inputs[0])
    u(c.outputs["Generated"], m.inputs[0]); u(m.outputs[0], r.inputs["Vector"]); u(r.outputs[0], nub.inputs[0])
    u(g.outputs[0], mul.inputs[1]); u(nub.outputs[0], mul.inputs[2]); u(mul.outputs[0], fondo.inputs[0])


def foco(p, a, energia, color, tam):
    l = bpy.data.lights.new("foco", "AREA")
    l.energy, l.color, l.size = energia, color, tam
    o = bpy.data.objects.new("foco", l)
    o.location = p
    bpy.context.scene.collection.objects.link(o)
    o.visible_camera = o.visible_glossy = False
    w.mirar(o, a)
    return o


class Toma:
    def __init__(self, n):
        self.n = n
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.debajo = n in (3, 5)
        den = {1: .011, 2: .0085, 3: .0165, 4: .0032, 5: .017, 6: .0034, 7: .010}[n]
        self.amb = dict(densidad=den, niebla=NIEBLA["agua" if self.debajo else "aire"])
        cielo(self.amb, self.debajo)
        self.mar, self.ola = w.mar(self.amb, self.debajo, altura={1: 1.25, 6: 1.9}.get(n, OLA), rep=5 if n in (6, 7) else 4)
        self.mar.location.y = {1: -190, 2: -160, 3: -140, 4: -110, 5: -140, 6: -270, 7: -60}[n]
        c = bpy.data.cameras.new("cam")
        self.cam = bpy.data.objects.new("cam", c)
        c.sensor_fit, c.sensor_height, c.clip_end = "VERTICAL", 36, 2000
        bpy.context.scene.collection.objects.link(self.cam)
        bpy.context.scene.camera = self.cam
        self.cri = self.barco = None
        if n != 7:
            self.cri = w.leviatan(self.amb, boca={5: .5, 6: .75}.get(n, .04))
            self.cri["raiz"].location.z = -2
            w.abrir(self.cri, .5)
        if n in (2, 3, 4, 5, 6):
            self.barco = w.pesquero(self.amb)
        getattr(self, f"m{n}")()

    def camara(self, p, a, lente, t, vaiven=1.0, flota=None):
        """Cámara de náufrago: sube y baja con dos periodos distintos y cabecea."""
        z = math.sin(t * 1.55 + .4) * .32 + math.sin(t * 2.7) * .11
        p = Vector(p) + Vector((.25 * math.sin(t * .9), 0, z)) * vaiven
        if flota is not None:
            p.z = max(p.z, w.nivel(self.mar, p.x, p.y) + flota)
        self.cam.location, self.cam.data.lens = p, lente
        w.mirar(self.cam, a)
        self.cam.rotation_euler.rotate_axis("Z", math.radians(1.5 * math.sin(t * 1.2 + 1)) * vaiven)

    def flotar(self, x, y, rumbo, t, escora=1.0):
        b = self.barco["raiz"]
        z = w.nivel(self.mar, x, y)
        dy = w.nivel(self.mar, x + 3 * math.sin(-rumbo), y + 3 * math.cos(rumbo)) - z
        b.location = (x, y, z - .05)
        b.rotation_euler = (math.atan2(dy, 3) * .7, math.radians(5 * math.sin(t * 1.3)) * escora, rumbo)
        self.barco["luz"].energy = 420 * (1 + .12 * math.sin(t * 17) + .08 * math.sin(t * 29))

    # ---- 1: una luz en la niebla
    def m1(self):
        for o in self.cri["raiz"].children:
            o.hide_render = True  # todavía es solo una luz
        self.faro(1.5, 40, 1.2)

    def faro(self, radio, halo, fuerza):
        k = w.Nodos("lampara"); e = k.n("Emission", Color=(.75, .9, 1, 1), Strength=22)
        v, f = w.esfera(24, 16)
        o = w.objeto("lampara", v, f, k.fin(e.outputs[0], self.amb)); o.location, o.scale = (0, -26.5, 7), (radio,) * 3
        self.halo, self.vh = w.disco_halo((0, -28, 7), halo, fuerza, caida=6.5)
        w.mirar(self.halo, (0, -400, 7)); self.lamp = e.inputs[1]

    def a1(self, t):
        self.camara((1.5, -152 + 1.6 * t, 1.2), (0, 0, 13), 40, t, 1.3, .30)
        q = 1 - .8 * suave(1.0, 1.25, t) + .8 * suave(1.45, 1.8, t)  # se apaga y vuelve, como un parpadeo
        self.vh.default_value, self.lamp.default_value = 1.2 * q, 22 * q

    # ---- 2: el pesquero sigue el faro
    def m2(self):
        w.abrir(self.cri, -.05); self.cri["brillo"].default_value = 0
        self.cri["dientes"].hide_render = True
        self.faro(1.1, 20, .8)
        atras, _ = w.disco_halo((0, 45, 4), 95, .10, caida=3)  # claridad detrás: recorta el islote
        w.mirar(atras, (0, -400, 4))
        foco((-60, 60, 70), (0, 0, 4), 420000, (.55, .72, 1), 30)

    def a2(self, t):
        self.flotar(2.6 - .5 * t, -92 + 2.2 * t, .16, t)
        self.camara((-2, -124 + .9 * t, 2.2), (1, 0, 14), 50, t, 1, .5)

    # ---- 3: la roca no tiene fondo
    def m3(self):
        foco((10, -60, 40), (0, -20, -30), 240000, (.35, .8, .8), 50)
        foco((-60, -50, 2), (0, 5, -28), 420000, (.2, .6, .65), 14)
        self.cri["brillo"].default_value = 0; self.cri["dientes"].hide_render = True
        foco((46, -70, 0), (0, 5, -25), 520000, (.3, .75, .75), 14)

    def a3(self, t):
        self.flotar(-1.5, -47 + .8 * t, .15, t)
        self.camara((20, -92 + 1.5 * t, -30 - 4 * t), (0, -8, -20 - 5 * t), 23, t, .8)

    # ---- 4: la luz es un ojo
    def m4(self):
        foco((-46, -40, 34), (0, -20, 6), 60000, (.6, .78, 1), 22)
        foco((45, -10, 40), (0, -15, 8), 60000, (.45, .65, 1), 20)
        self.halo, self.vh = w.disco_halo((0, -40, 6), 24, .0)
        w.mirar(self.halo, (0, -400, 6))

    def a4(self, t):
        ab = suave(.35, 1.7, t) - .75 * (suave(2.45, 2.56, t) - suave(2.62, 2.85, t))
        w.abrir(self.cri, .82 * ab)
        self.cri["pupila"].default_value = .36 - .24 * suave(1.5, 2.3, t)
        self.cri["brillo"].default_value = .75
        self.vh.default_value = .035 * ab
        self.flotar(1.0 + .25 * t, -43, 1.35, t)
        self.camara((-1.5, -79 + 1.9 * t, 2.6), (.2, -20, 6.1), 78, t, .5, .5)

    # ---- 5: los dientes
    def m5(self):
        foco((-38, -62, -7), (0, -32, -15), 42000, (.5, .92, .92), 7)
        foco((6, -84, -34), (0, -30, -20), 14000, (.4, .85, .8), 10)
        foco((24, -30, 26), (0, -30, -10), 60000, (.3, .8, .8), 26)
        w.abrir(self.cri, .8); self.cri["brillo"].default_value = .7; self.cri["pupila"].default_value = .14

    def a5(self, t):
        self.cri["raiz"].location = (0, -3.6 * t, -5 + .5 * t)
        self.flotar(4, -60, 1.2, t)
        self.camara((-17 - .8 * t, -70 + .6 * t, -13), (-1, -34 - 3 * t, -13.5), 27, t, .8)

    # ---- 6: el islote se levanta
    def m6(self):
        foco((-150, 150, 190), (0, 0, 40), 5200000, (.55, .72, 1), 60)
        foco((170, -60, 90), (0, 0, 45), 2600000, (.45, .65, 1), 40)
        self.cri["brillo"].default_value = 5; w.abrir(self.cri, .85); self.cri["pupila"].default_value = .15
        self.halo, self.vh = w.disco_halo((0, 0, 0), 44, .15)
        self.casc, self.mp = w.cortinas(self.cri, self.amb)
        self.espuma = [w.disco_halo((0, 0, 0), 1, .05, color=(.75, .85, .95), caida=2.2) for _ in range(9)]

    def a6(self, t):
        z = -14 + 72 * (t / 4.5) ** 1.25
        r = self.cri["raiz"]
        r.location = (0, 0, z)
        r.rotation_euler = (math.radians(9 - 5 * t / 4.5), 0, math.radians(3 * math.sin(t * .7)))
        ojo = r.matrix_basis @ Vector(w.OJO)
        ojo += (Vector((0, -240, 2)) - ojo).normalized() * 34
        self.halo.location = ojo; w.mirar(self.halo, (0, -240, 2))
        self.mp.inputs["Location"].default_value.z = 3.4 * t
        for i, (o, v) in enumerate(self.espuma):
            a = i / 9 * 6.28
            s = 13 + 5 * math.sin(i * 2.1 + t * 1.9)
            o.location, o.scale = (17 * math.cos(a), 22 + 14 * math.sin(a) - 20, 1.5 + 2 * math.sin(t * 2 + i)), (s, s * .55, s)
            w.mirar(o, (0, -240, 2)); v.default_value = .16
        self.flotar(7 + .5 * t, -158 - 2.2 * t, .5, t, 2.6)
        self.camara((0, -232 - 3 * t, 2.2), (0, 0, 22 + 4 * t), 64, t, 1.6, .5)

    # ---- 7: muchas luces
    def m7(self):
        rng = np.random.default_rng(11)
        self.luces = []
        v, f = w.esfera(20, 14)
        for i in range(17):
            y = rng.uniform(80, 210)
            p = Vector((rng.uniform(-.24, .24) * (y + 10), y, 4 + 44 * rng.random() ** 2.2 * y / 210))
            if i == 0:
                p = Vector((0, 118, 7))
            k = w.Nodos("lejana"); e = k.n("Emission", Color=(.72, .88, 1, 1))
            m = k.fin(e.outputs[0], self.amb)
            o = w.objeto("lejana", v, f, m); o.location, o.scale = p, (.75,) * 3
            h, vh = w.disco_halo(p, 13, 0, caida=7); w.mirar(h, (0, -8, p.z))
            self.luces.append((o, h, e.inputs[1], vh, 1.0 + .17 * i + (.3 if i else -.2)))
        farol = w.m_simple("llama", (1, .5, .16), .5, self.amb, 16)
        self.farol = w.vacio("farol")
        w.objeto("vela", [(x * .10, y * .10, z * .15 + .22) for x, y, z in v], f, farol, self.farol)
        hierro = w.m_simple("hierro", (.03, .03, .03), .4, self.amb)
        for a, b, c, d, e2, g in ((0, 0, 0, .34, .34, .05), (0, 0, .46, .36, .36, .05), (.15, .15, 0, .03, .03, .5), (-.15, .15, 0, .03, .03, .5),
                                  (.15, -.15, 0, .03, .03, .5), (-.15, -.15, 0, .03, .03, .5), (0, 0, .5, .16, .16, .12), (.1, .3, -.08, 1.5, .2, .07)):
            q = [(a + i * d / 2, b + j * e2 / 2, c + k2 * g) for k2 in (0, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            w.objeto("pieza", q, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], hierro, self.farol, False)
        l = bpy.data.lights.new("l", "POINT"); l.energy, l.color, l.shadow_soft_size = 14, (1, .55, .22), .08
        o = bpy.data.objects.new("l", l); o.parent = self.farol; o.location.z = .25
        bpy.context.scene.collection.objects.link(o); self.lf = l

    def a7(self, t):
        x, y = .15, 1.5 + .12 * t
        self.farol.location = (x, y, w.nivel(self.mar, x, y) + .02)
        self.farol.rotation_euler = (math.radians(7 * math.sin(t * 1.4)), math.radians(9 * math.sin(t * 1.1 + 1)), .5 + .06 * t)
        self.lf.energy = 14 * (1 + .18 * math.sin(t * 19) + .1 * math.sin(t * 31))
        for bola, disco, e, h, t0 in self.luces:
            q = suave(t0, t0 + .35, t)
            q *= 1 - suave(4.75, 4.85, t) + suave(4.95, 5.12, t)  # parpadean todas a la vez: son ojos
            if t0 != self.luces[0][4]:  # queda una sola y enlaza con la primera toma
                q *= 1 - suave(5.45, 5.75, t)
            bola.hide_render = disco.hide_render = q < .01
            e.default_value, h.default_value = 16 * q, .75 * q
        self.camara((0, -4.2 + .1 * t, 1.1), (0, 40, 7.0), 36, t, .45, .45)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("carpeta"); a.add_argument("toma", type=int)
    a.add_argument("--ancho", type=int, default=608); a.add_argument("--muestras", type=int, default=20)
    a.add_argument("--de", type=int, default=0); a.add_argument("--a", type=int); a.add_argument("--salto", type=int, default=1)
    a = a.parse_args()
    T = Toma(a.toma)
    s = bpy.context.scene
    r, c = s.render, s.cycles
    r.engine, c.device = "CYCLES", "CPU"
    r.resolution_x, r.resolution_y = a.ancho, a.ancho * 16 // 9 // 2 * 2
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = a.muestras, True, .03
    c.max_bounces, c.glossy_bounces, c.diffuse_bounces, c.transparent_max_bounces = 3, 2, 1, 14
    c.use_denoising, c.sample_clamp_indirect, r.use_persistent_data = True, 3, True
    s.view_settings.view_transform, s.view_settings.look = "AgX", "AgX - Medium High Contrast"
    s.view_settings.exposure = {3: 1.3, 5: 1.2}.get(a.toma, 1.0)
    os.makedirs(a.carpeta, exist_ok=True)
    for i in range(a.de, a.a or round(DUR[a.toma] * FPS), a.salto):
        ruta = os.path.join(a.carpeta, f"{a.toma}_{i:04d}.png")
        if os.path.exists(ruta):
            continue
        t0, t = time.time(), i / FPS
        T.ola.time = 1 + t * .95 + {1: 0, 7: 0}.get(a.toma, a.toma * 5)
        bpy.context.view_layer.update()
        getattr(T, f"a{a.toma}")(t)
        r.filepath = ruta + ".tmp.png"
        bpy.ops.render.render(write_still=True)
        os.replace(r.filepath, ruta)
        print("cuadro", a.toma, i, round(time.time() - t0, 1), flush=True)


if __name__ == "__main__":
    main()
