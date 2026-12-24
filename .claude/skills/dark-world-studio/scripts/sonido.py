"""Banda sonora original: música y efectos sintetizados con numpy, atados a los cortes del video.

Todo se genera desde cero (osciladores y ruido), así que no hay muestras ni canciones de terceros.
"""
import subprocess
import wave

import numpy as np

SR = 48000

# acordes: semitonos respecto a la raíz. capas: volumen (dB) de cada capa.
ESTILOS = {
    "viking":     dict(bpm=84, raiz=36.71, acordes=[[0, 7, 12, 15], [-4, 3, 8, 12], [-2, 5, 10, 14], [0, 7, 12, 19]],
                       capas=dict(dron=-15, coro=-10, tambores=-3, cuerdas=-19, metales=-12)),
    "coros":      dict(bpm=66, raiz=36.71, acordes=[[0, 7, 12, 15], [-4, 3, 8, 15], [-7, 0, 5, 12], [0, 7, 12, 14]],
                       capas=dict(dron=-14, coro=-5, tambores=-10, metales=-17)),
    "guerra":     dict(bpm=100, raiz=32.70, acordes=[[0, 7, 12, 12]],
                       capas=dict(dron=-16, coro=-18, tambores=-1, metales=-13)),
    "oscura":     dict(bpm=72, raiz=32.70, acordes=[[0, 7, 12, 15], [1, 8, 13, 17], [0, 7, 12, 15], [-1, 6, 11, 15]],
                       capas=dict(dron=-9, coro=-13, tambores=-7, metales=-9, cuerdas=-22)),
    "terror":     dict(bpm=60, raiz=30.87, acordes=[[0, 1, 13, 18], [0, 6, 13, 19]],
                       capas=dict(dron=-8, coro=-12, latido=-6, metales=-14)),
    "orquestal":  dict(bpm=112, raiz=36.71, acordes=[[0, 7, 12, 15], [-4, 3, 8, 12], [-9, 3, 6, 10], [-2, 5, 10, 14]],
                       capas=dict(dron=-17, coro=-12, tambores=-6, cuerdas=-11, metales=-8)),
    "suspenso":   dict(bpm=90, raiz=34.65, acordes=[[0, 7, 12, 13], [1, 8, 13, 14]],
                       capas=dict(dron=-10, coro=-18, latido=-9, cuerdas=-13, metales=-13)),
    # Voces graves de hombre a capela y tambor lento. La melodía (semitonos, dos pulsos por nota) es propia.
    "abismal":    dict(bpm=76, raiz=36.71, acordes=[[0, 7, 12, 15], [0, 7, 10, 14], [-4, 3, 8, 12], [-2, 5, 10, 14]],
                       melodia=[7, 7, 5, 7, 10, 9, 7, None, 5, 3, 5, 2, 0, -2, 0, None], octava_coro=1, apertura=-15,
                       capas=dict(dron=-15, coro=-9, voz=-4, tambores=-5, metales=-12)),
}

# Qué suena en cada fase (multiplicador por capa) y qué densidad tienen los tambores.
FASES = {
    "hook":       dict(voz=0.35, dron=.9, coro=.35, metales=0, tambores=0, cuerdas=0, latido=.7, densidad=0),
    "impacto":    dict(voz=0.7, dron=.8, coro=.45, metales=0, tambores=.55, cuerdas=.0, latido=.8, densidad=1),
    "intensidad": dict(voz=0.9, dron=.9, coro=.65, metales=.35, tambores=.8, cuerdas=.75, latido=1, densidad=2),
    "epico":      dict(voz=1, dron=1, coro=1.0, metales=1, tambores=1, cuerdas=1, latido=1, densidad=3),
    "final":      dict(voz=0.5, dron=.7, coro=.5, metales=0, tambores=0, cuerdas=0, latido=.6, densidad=0),
}


def db(x):
    return 10 ** (x / 20)


def _n(dur):
    return max(1, int(round(dur * SR)))


def _t(dur):
    return np.arange(_n(dur)) / SR


def filtrar(x, bajo=None, alto=None, orden=2):
    """Pasa-banda suave por FFT (bajo/alto en Hz)."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if bajo:
        g *= 1 / np.sqrt(1 + (bajo / np.maximum(f, 1e-3)) ** (2 * orden))
    if alto:
        g *= 1 / np.sqrt(1 + (f / alto) ** (2 * orden))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def normal(x):
    return x / (np.max(np.abs(x)) + 1e-9)


def env(n, ataque, caida):
    e = np.ones(n)
    a, c = min(n, _n(ataque)), min(n, _n(caida))
    e[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    e[n - c:] *= np.cos(np.linspace(0, np.pi / 2, c)) ** 2
    return e


def lento(n, hz, rng):
    """Curva aleatoria suave entre 0 y 1 que cambia unas `hz` veces por segundo."""
    k = max(4, int(n / SR * hz) + 4)
    p = rng.random(k)
    x = np.linspace(0, k - 1.001, n)
    i = x.astype(int)
    f = (1 - np.cos((x - i) * np.pi)) / 2
    return p[i] * (1 - f) + p[np.minimum(i + 1, k - 1)] * f


def armonicos(f0, t, peso, rng, vibrato=0.0):
    fase = 2 * np.pi * f0 * t
    if vibrato:
        fase = fase + vibrato * f0 / 5 * np.sin(2 * np.pi * (4.6 + rng.random()) * t + rng.random() * 6)
    out = np.zeros_like(t)
    for k in range(1, 60):
        if f0 * k > 9000:
            break
        a = peso(k, f0 * k)
        if a > 1e-3:
            out += a * np.sin(k * fase + rng.random() * 6.28)
    return out


def reverb(st, rng, dur=3.2, mezcla=.35):
    n = _n(dur)
    caida = np.exp(-np.arange(n) / SR * 6.9 / dur)
    out = []
    for c in range(2):
        ir = filtrar(rng.standard_normal(n) * caida, 120, 4200, 1)
        ir[:_n(.018)] = 0
        ir /= np.sqrt(np.sum(ir ** 2))
        m = len(st[c]) + n
        mojado = np.fft.irfft(np.fft.rfft(st[c], m) * np.fft.rfft(ir, m), m)[:len(st[c])]
        out.append(st[c] * (1 - mezcla * .5) + mojado * mezcla)
    return np.array(out)


# ---------- instrumentos (mono, pico 1) ----------
def tambor(rng, grave=True):
    t = _t(1.6 if grave else .6)
    f0 = 52 if grave else 92
    f = f0 * (1 + 1.6 * np.exp(-t * 32))
    cuerpo = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * (3.4 if grave else 7))
    piel = filtrar(rng.standard_normal(len(t)), 180, 2600) * np.exp(-t * 34)
    return normal(np.tanh(1.8 * (cuerpo + .5 * piel)))


def braam(f0, dur, rng):
    t = _t(dur)
    x = np.zeros_like(t)
    for semi, g in ((0, 1), (.09, .8), (-.08, .8), (12.05, .5), (7, .35)):
        x += g * armonicos(f0 * 2 ** (semi / 12), t, lambda k, f: 1 / k / (1 + (f / 900) ** 3), rng)
    abre = np.minimum(1, t / .12) * np.exp(-t * 2.2 / dur)
    x = np.tanh(normal(x) * 3) * abre
    return normal(x) * env(len(t), .02, dur * .5)


def cantores(f0, dur, rng, vocal="o"):
    formantes = {"a": ((730, 1), (1090, .5), (2440, .15)), "o": ((450, 1), (800, .45), (2500, .06)),
                 "u": ((320, 1), (700, .25), (2300, .03))}[vocal]

    def peso(k, f):
        return (.05 + sum(g * np.exp(-((f - c) / (110 + c * .09)) ** 2) for c, g in formantes)) / k ** .35
    t = _t(dur)
    x = sum(armonicos(f0 * 2 ** (rng.normal(0, .07) / 12), t, peso, rng, .035) for _ in range(4))
    aire = filtrar(rng.standard_normal(len(t)), 900, 3500) * .02 * np.max(np.abs(x))
    return normal(x + aire) * env(len(t), min(.7, dur / 3), min(.9, dur / 3))


def cuerda(f0, dur, rng):
    t = _t(dur)
    x = sum(armonicos(f0 * d, t, lambda k, f: 1 / k / (1 + (f / 2600) ** 2), rng) for d in (1, 1.004, .996))
    return normal(x) * np.exp(-t * 5 / dur) * env(len(t), .012, .04)


# ---------- efectos ----------
def _oceano(d, rng):
    n = _n(d)
    grave = filtrar(rng.standard_normal(n), 28, 260) * (.45 + .55 * lento(n, .35, rng))
    espuma = filtrar(rng.standard_normal(n), 500, 6000, 1) * lento(n, .4, rng) ** 2
    return normal(grave) + .42 * normal(espuma)


def _viento(d, rng):
    n = _n(d)
    r = rng.standard_normal(n)
    out = np.zeros(n)
    for c in (240, 420, 760, 1300):
        out += normal(filtrar(r, c * .86, c * 1.16, 5)) * lento(n, .6, rng) ** 2 * (400 / c) ** .4
    return out


def _lluvia(d, rng):
    n = _n(d)
    gotas = np.zeros(n)
    i = rng.integers(0, n, int(d * 220))
    gotas[i] = rng.random(len(i))
    return normal(filtrar(rng.standard_normal(n), 1500, 9000, 1)) * .5 + normal(filtrar(gotas, 1800, 8000)) * .6


def _fuego(d, rng):
    n = _n(d)
    chasquidos = np.zeros(n)
    i = rng.integers(0, n, int(d * 14))
    chasquidos[i] = rng.random(len(i)) ** 3
    kern = np.exp(-np.arange(_n(.03)) / SR * 160) * rng.standard_normal(_n(.03))
    chasquidos = np.convolve(chasquidos, kern)[:n]
    return normal(filtrar(rng.standard_normal(n), 22, 130)) * (.6 + .4 * lento(n, 1, rng)) + .4 * normal(chasquidos)


def _bosque(d, rng):
    n = _n(d)
    hojas = normal(filtrar(rng.standard_normal(n), 1200, 5200, 1)) * lento(n, .5, rng) ** 2 * .5
    hueco = normal(filtrar(rng.standard_normal(n), 60, 190)) * lento(n, .3, rng) * .7
    return hojas + hueco


def _vacio(d, rng):
    n = _n(d)
    return normal(filtrar(rng.standard_normal(n), 35, 120)) * (.6 + .4 * lento(n, .3, rng)) \
        + .25 * normal(filtrar(rng.standard_normal(n), 380, 420, 6)) * lento(n, .25, rng) ** 2


def _submarino(d, rng):
    n = _n(d)
    presion = normal(filtrar(rng.standard_normal(n), 25, 95)) * (.65 + .35 * lento(n, .3, rng))
    return presion + .3 * normal(filtrar(rng.standard_normal(n), 120, 420)) * lento(n, .5, rng) ** 2


def _trueno(d, rng):
    d = d or 5
    t = _t(d)
    n = len(t)
    crac = filtrar(rng.standard_normal(n), 300, 7000, 1) * np.exp(-t * 13) * (.4 + .6 * lento(n, 40, rng))
    rueda = filtrar(rng.standard_normal(n), 24, 150) * np.exp(-t * .95) * (.25 + lento(n, 5, rng))
    return np.tanh(1.4 * (normal(crac) * .7 + normal(rueda)))


def _golpe(d, rng):
    d = d or 3.5
    t = _t(d)
    f = 30 + 62 * np.exp(-t * 9)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.7)
    ruido = normal(filtrar(rng.standard_normal(len(t)), 60, 1500)) * np.exp(-t * 11)
    return np.tanh(2 * (sub + .7 * ruido))


def _ola(d, rng):
    d = d or 3
    t = _t(d)
    r = rng.standard_normal(len(t))
    sube = np.where(t < d * .28, (t / (d * .28)) ** 2, np.exp(-(t - d * .28) * 2.6 / d * 1.6))
    return (normal(filtrar(r, 35, 380)) + .6 * normal(filtrar(r, 700, 7000, 1))) * sube


def _crujido(d, rng):
    d = d or 1.8
    t = _t(d)
    ritmo = 26 + 46 * lento(len(t), 3, rng)
    pulsos = (np.diff(np.floor(np.cumsum(ritmo) / SR), prepend=0) > 0) * rng.random(len(t))
    x = sum(filtrar(pulsos, c * .93, c * 1.07, 4) * g for c, g in ((310, 1), (720, .7), (1450, .35)))
    return normal(x) * env(len(t), .15, .5)


def _subida(d, rng):
    d = d or 3
    t = _t(d)
    p = t / d
    ruido = normal(filtrar(rng.standard_normal(len(t)), 700, 6000, 1))
    tono = np.sin(2 * np.pi * np.cumsum(70 * 2 ** (p * 2.4)) / SR)
    return (ruido * .6 + tono * .5) * p ** 2.6 * env(len(t), .01, .02)


def _barrido(d, rng):
    d = d or 1
    t = _t(d)
    return normal(filtrar(rng.standard_normal(len(t)), 250, 3200, 1)) * np.sin(np.pi * (t / d) ** 1.4) ** 3


def _latido(d, rng):
    t = _t(.9)
    out = np.zeros_like(t)
    for ini, g in ((0, 1), (.24, .7)):
        u = np.maximum(0, t - ini)
        out += g * (t >= ini) * np.sin(2 * np.pi * 47 * u) * np.exp(-u * 15)
    return normal(out)


def _rugido(d, rng):
    d = d or 3.5
    t = _t(d)
    n = len(t)
    tono = (34 + 40 * np.sin(np.pi * np.minimum(1, t / d) ** .6)) * (1 + .12 * (lento(n, 9, rng) - .5))
    fase = 2 * np.pi * np.cumsum(tono) / SR
    garganta = sum(np.sin(k * fase + rng.random() * 6) / k ** .7 for k in range(1, 26))
    aspero = .45 + .55 * np.abs(np.sin(fase / 2 + 2 * lento(n, 14, rng)))  # pliegues que baten
    x = normal(garganta) * aspero + .5 * normal(filtrar(rng.standard_normal(n), 150, 1600)) * lento(n, 12, rng)
    x = normal(filtrar(x, 30, 700)) + .55 * normal(filtrar(x, 380, 900, 3)) + .25 * normal(filtrar(x, 1300, 2200, 3))
    return np.tanh(1.8 * x) * env(n, .25, d * .55)


def _lamento(d, rng):
    """Llamada lejana bajo el agua."""
    d = d or 5
    t = _t(d)
    p = t / d
    f = 62 * 2 ** (.9 * np.sin(np.pi * p ** .7) + .06 * np.sin(2 * np.pi * 3.1 * t) * p)
    fase = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(k * fase) / k ** 1.4 for k in range(1, 9)) * env(len(t), d * .3, d * .45)
    return reverb(np.array([x, x]), rng, 4, .9).mean(0)


def _burbujas(d, rng):
    d = d or 2
    out = np.zeros(_n(d))
    for _ in range(int(26 * d)):
        u = _t(rng.uniform(.02, .07))
        f0 = rng.uniform(280, 1500)
        b = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 9 * u)) / SR) * np.exp(-u * 60) * rng.uniform(.2, 1)
        i = int((rng.random() ** 1.5) * (len(out) - len(b)))
        out[i:i + len(b)] += b
    return out + .5 * np.max(np.abs(out)) * normal(filtrar(rng.standard_normal(len(out)), 60, 500)) * np.exp(-_t(d) * 3)


def _eco(d, rng):
    d = d or 4
    t = _t(d)
    out = np.zeros_like(t)
    golpe = np.sin(2 * np.pi * 420 * _t(.12)) * np.exp(-_t(.12) * 45)
    for i in range(int(d / .42)):
        a = _n(i * .42)
        b = golpe[:max(0, len(t) - a)]
        out[a:a + len(b)] += b * .62 ** i
    return out


AMBIENTES = {"oceano": _oceano, "viento": _viento, "lluvia": _lluvia, "fuego": _fuego, "bosque": _bosque,
             "vacio": _vacio, "submarino": _submarino}
EFECTOS = {"trueno": _trueno, "golpe": _golpe, "ola": _ola, "crujido": _crujido, "subida": _subida,
           "barrido": _barrido, "latido": _latido, "eco": _eco,
           "rugido": _rugido, "lamento": _lamento, "burbujas": _burbujas}


# ---------- mezcla ----------
def poner(bus, x, t0, gan=1.0, pan=0.0):
    i = int(round(t0 * SR))
    x = np.atleast_2d(x)
    if i < 0:
        x, i = x[:, -i:], 0
    m = min(x.shape[1], bus.shape[1] - i)
    if m <= 0:
        return
    izq, der = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
    bus[0, i:i + m] += x[0, :m] * gan * izq
    bus[1, i:i + m] += x[-1, :m] * gan * der


def leer(ruta, desde=0, dur=None, velocidad=1.0):
    orden = ["ffmpeg", "-v", "error", "-ss", str(desde)]
    if dur:
        orden += ["-t", str(dur)]
    orden += ["-i", str(ruta), "-vn"]
    if velocidad != 1:
        orden += ["-af", f"atempo={min(2, max(.5, velocidad))}"]
    orden += ["-ac", "2", "-ar", str(SR), "-f", "f32le", "-"]
    crudo = subprocess.run(orden, capture_output=True, check=True).stdout
    return np.frombuffer(crudo, np.float32).reshape(-1, 2).T.astype(float)


def golpes_de(ruta):
    """Segundos donde un archivo de música tiene ataques fuertes (para cortar encima)."""
    x = leer(ruta).mean(0)
    h = SR // 100
    e = np.sqrt((x[:len(x) // h * h].reshape(-1, h) ** 2).mean(1))
    s = np.maximum(0, np.diff(np.log(e + 1e-4), prepend=np.log(e[0] + 1e-4)))
    s = np.convolve(s, np.ones(3), "same")
    corte = s.mean() + 1.5 * s.std()
    return [i / 100 for i in range(1, len(s) - 1) if s[i] > corte and s[i] >= s[i - 1] and s[i] > s[i + 1]]


def musica(estilo, escenas, total, semilla):
    """escenas: lista de (inicio, fin, fase)."""
    cfg = ESTILOS[estilo]
    rng = np.random.default_rng(semilla)
    pulso, raiz, capas = 60 / cfg["bpm"], cfg["raiz"], cfg["capas"]
    n = _n(total)
    tono, perc = np.zeros((2, n)), np.zeros((2, n))
    hz = lambda semi, oct=0: raiz * 2 ** (semi / 12 + oct)

    def fase_en(t):
        for a, b, f in escenas:
            if t < b - 1e-6:
                return FASES[f]
        return FASES[escenas[-1][2]]

    def nivel(capa, t):
        return db(capas[capa]) * fase_en(t)[capa] if capa in capas else 0

    # dron continuo que sigue la intensidad de cada fase
    t = _t(total)
    curva = np.interp(t, [x for a, b, _ in escenas for x in (a + .15, max(a + .2, b - .15))],
                      [FASES[f]["dron"] for _, _, f in escenas for _ in (0, 1)])
    for pan in (-.7, .7):
        d = sum(armonicos(hz(s, 0) * (1 + rng.normal(0, .002)), t, lambda k, f: 1 / k / (1 + (f / 260) ** 2), rng)
                for s in (0, 12, 19))
        poner(tono, normal(d) * curva * (.75 + .25 * lento(n, .5, rng)), 0, db(capas["dron"]), pan)

    # acordes: coro y metales, un acorde por compás
    compas = 4 * pulso
    for c in range(int(np.ceil(total / compas))):
        t0 = c * compas
        acorde = cfg["acordes"][c % len(cfg["acordes"])]
        # el volumen se mira a mitad de compás para que la fase nueva entre a tiempo
        g = max(nivel("coro", t0), nivel("coro", min(total, t0 + compas / 2)))
        if g:
            for i, s in enumerate(acorde):
                vocal = "a" if fase_en(t0 + compas / 2)["densidad"] == 3 and i > 1 else "o" if i else "u"
                poner(tono, cantores(hz(s, cfg.get("octava_coro", 2)), compas + .8, rng, vocal), t0, g * .42, (-.6, .6, -.25, .3)[i % 4])
        g = nivel("metales", t0 + .01)
        if g:
            poner(tono, braam(hz(acorde[0], 1), compas, rng), t0, g * .8)

    melodia = cfg.get("melodia", [])
    for i in range(int(total / (2 * pulso)) if melodia else 0):
        t0, s = i * 2 * pulso, melodia[i % len(melodia)]
        if s is None:
            continue
        for desvio, pan in ((0, 0), (-12, -.35), (.05, .35)):  # solista, bajo profundo y doblaje
            poner(tono, cantores(hz(s + desvio, 2), 2 * pulso + .5, rng, "oau"[i % 3]), t0,
                  nivel("voz", t0 + .01) * (.8 if desvio == 0 else .5), pan)

    # percusión y cuerdas por pulso
    patrones = {1: "T.......t.......", 2: "T...t.t.T...t.tt", 3: "T.t.T.ttT.t.TtTt"}
    bombo, caja = [tambor(rng) for _ in range(3)], [tambor(rng, False) for _ in range(3)]
    paso = pulso / 2
    for i in range(int(total / paso)):
        t0 = i * paso
        f = fase_en(t0)
        if f["densidad"] and "tambores" in capas:
            g, golpe = nivel("tambores", t0), patrones[f["densidad"]][i % 16]
            if golpe == "T":
                poner(perc, bombo[i % 3], t0 + rng.normal(0, .003) * (i > 0), g * rng.uniform(.88, 1), rng.uniform(-.2, .2))
            elif golpe == "t":
                poner(perc, caja[i % 3], t0 + rng.normal(0, .005), g * rng.uniform(.4, .6), rng.uniform(-.7, .7))
        g = nivel("cuerdas", t0)
        if g:
            ac = cfg["acordes"][int(t0 / compas) % len(cfg["acordes"])]
            s = ac[(0, 2, 1, 2, 3, 2, 1, 2)[i % 8]]
            poner(tono, cuerda(hz(s, 2), paso * .95, rng), t0, g * (1 if i % 4 == 0 else .7), .35)
        if "latido" in capas and i % 2 == 0:
            poner(perc, _latido(0, rng), t0, nivel("latido", t0))

    # acentos en los cambios de fase: golpe al abrir, subida antes del clímax, golpe seco al cerrar
    previa = None
    for a, b, f in escenas:
        if f != previa:
            if f == "hook":
                poner(tono, braam(hz(0, 1), min(4, total), rng), a, db(-5 + cfg.get("apertura", 0)))
                poner(perc, _golpe(0, rng), a, db(-3 + cfg.get("apertura", 0)))
            elif f == "epico":
                d = min(a, compas)
                poner(tono, _subida(d, rng), a - d, db(-9))
                poner(tono, braam(hz(0, 1), 4, rng), a, db(-3))
                poner(perc, _golpe(0, rng), a, db(-1))
            elif f == "final":
                poner(perc, _golpe(0, rng), a, db(-3))
                poner(tono, braam(hz(0, 0), 3, rng), a, db(-9))
        previa = f
    return reverb(tono, rng, 3.4, .5) + reverb(perc, rng, 2.2, .28)


def en_bucle(x, total):
    """Repite un archivo con cruces de 0,3 s hasta cubrir `total`."""
    out, c, pos = np.zeros((2, _n(total))), _n(.3), 0
    if x.shape[1] <= 3 * c:
        c = 0
    while pos < out.shape[1]:
        y = x.copy()
        if c:
            y[:, -c:] *= np.linspace(1, 0, c)
            if pos:
                y[:, :c] *= np.linspace(0, 1, c)
        poner(out, y, pos / SR)
        pos += x.shape[1] - c
    return out


def guardar(ruta, st):
    pico = np.max(np.abs(st))
    st = st * (.89 / pico if pico > 0 else 1)
    with wave.open(str(ruta), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((st.T * 32767).astype("<i2").tobytes())


def banda_sonora(p, escenas, total, raiz, destino, cruce=0):
    """p: proyecto. escenas: (inicio, fin, fase, escena). Escribe un WAV con todo mezclado."""
    semilla = int(p.get("semilla", 7))
    rng = np.random.default_rng(semilla + 1)
    m = p.get("musica") or {}
    bus = np.zeros((2, _n(total)))
    if m.get("archivo"):
        x = leer(raiz / m["archivo"], m.get("desde", 0), total)
        x = x / (np.max(np.abs(x)) + 1e-9)
        x[:, -_n(.5):] *= np.linspace(1, 0, _n(.5)) if x.shape[1] >= _n(.5) else 1
        poner(bus, x, 0, db(m.get("ganancia", 0)))
    elif m.get("estilo"):
        x = musica(m["estilo"], [e[:3] for e in escenas], total, semilla)
        poner(bus, x / np.max(np.abs(x)), 0, db(m.get("ganancia", 0)))

    def pista(s, dur, tabla):
        if s.get("archivo"):
            x = leer(raiz / s["archivo"], s.get("desde", 0), s.get("duracion"))
            return x / (np.max(np.abs(x)) + 1e-9)
        x = tabla[s["tipo"]](dur, rng)
        return x / (np.max(np.abs(x)) + 1e-9)

    for a in p.get("ambiente", []):
        # Se genera `cruce` de más y se funde sobre el principio: el ambiente no salta al repetir.
        if a.get("archivo"):
            x = en_bucle(pista(a, None, AMBIENTES), total + cruce)
        else:
            x = np.array([pista(a, total + cruce, AMBIENTES) for _ in range(2)])
        n, c = _n(total), min(_n(cruce), x.shape[1] - _n(total))
        cuerpo = x[:, :n].copy()
        if c > 0:
            r = np.linspace(0, np.pi / 2, c)
            cuerpo[:, :c] = cuerpo[:, :c] * np.sin(r) + x[:, n:n + c] * np.cos(r)
        poner(bus, cuerpo, 0, db(a.get("ganancia", -14)))
    for ini, fin, _, e in escenas:
        for s in e.get("sfx", []):
            poner(bus, pista(s, s.get("duracion"), EFECTOS), ini + s.get("en", 0), db(s.get("ganancia", -8)),
                  s.get("pan", 0))
        if e.get("audio_clip") is not None:
            v = e.get("velocidad", 1)
            x = leer(raiz / e["fuente"], e.get("desde", 0), (fin - ini) * v, v)
            if x.size:
                x *= env(x.shape[1], .04, .08)
                poner(bus, x, ini, db(e["audio_clip"]))
    guardar(destino, bus)
