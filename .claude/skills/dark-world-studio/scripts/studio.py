#!/usr/bin/env python3
"""Dark World Cinematic Studio: de un guion (proyecto.json) a un video vertical listo para publicar.

  studio.py revisar                                   qué hay instalado
  studio.py nuevo --titulo T --categoria C            crea el proyecto con las 5 fases
  studio.py validar  P                                comprueba el guion
  studio.py pedidos  P                                prompts pendientes, listos para Higgsfield
  studio.py buscar   "storm ocean waves"              metraje real gratis (Wikimedia Commons)
  studio.py traer    P ESCENA URL|ARCHIVO --herramienta H   guarda un clip o imagen y su procedencia
  studio.py montar   P [--borrador]                   música, efectos, color, montaje y bucle
  studio.py control  P                                control de calidad y hoja de contactos
  studio.py publicar P                                copias por plataforma y textos
  studio.py lista                                     todos los proyectos
  studio.py usados                                    criaturas, barcos y escenarios que ya salieron
"""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

CATEGORIAS = ["dark-ocean", "viking-nordic", "extreme-vertigo", "terrifying-nature", "dark-mystery", "monstruos"]
FASES = ["hook", "impacto", "intensidad", "epico", "final"]
MOVIMIENTOS = ["fijo", "acercar", "alejar", "vertigo", "caida", "subir", "bajar", "izquierda", "derecha"]
ATMOSFERAS = ["lluvia", "nieve", "ceniza", "niebla", "plancton"]
ENTRADAS = {"flash": ("white", .16), "negro": ("black", .3), "inmersion": ("0x02080c", .35)}
IMAGENES = {".png", ".jpg", ".jpeg", ".webp"}
VIDEOS = {".mp4", ".mov", ".webm", ".mkv", ".ogv", ".m4v"}
PLATAFORMAS = {  # bitrate máximo de video y textos
    "youtube-shorts": dict(mbps=16, titulo=100, etiquetas=5),
    "facebook-reels": dict(mbps=10, titulo=255, etiquetas=5),
    "instagram-reels": dict(mbps=10, titulo=125, etiquetas=5),
    "tiktok": dict(mbps=12, titulo=150, etiquetas=5),
}
# use_case decide el modelo de imagen y su precio: film_story sale al doble que estos (medido el 2026-12-24).
USO = {"dark-ocean": "nature_animals", "viking-nordic": "nature_animals", "extreme-vertigo": "places",
       "terrifying-nature": "nature_animals", "dark-mystery": "places", "monstruos": "nature_animals"}
PLANTILLAS = {
    "dark-ocean": ("viking", "oceano", "abismo"),
    "viking-nordic": ("viking", "oceano", "nordico"),
    "extreme-vertigo": ("suspenso", "viento", "acero"),
    "terrifying-nature": ("orquestal", "viento", "brasa"),
    "dark-mystery": ("terror", "vacio", "ceniza"),
    "monstruos": ("abismal", "oceano", "abisal"),
}
# Color: contraste, curva por canal y tinte de sombras/luces.
COLORES = {
    "abismo": "eq=contrast=1.06:saturation=.78,curves=r='0/0 .5/.47 1/1':g='0/.002 .5/.485 1/1':b='0/.008 .5/.5 1/1',"
              "colorbalance=rs=-.015:bs=.012:rh=.02:bh=-.015",
    "nordico": "eq=contrast=1.05:saturation=.66,curves=r='0/0 .5/.49 1/1':g='0/0 .5/.5 1/1':b='0/.008 .5/.525 1/1',"
               "colorbalance=bs=.012:rh=.03:bh=-.025",
    "acero": "eq=contrast=1.08:saturation=.85,curves=r='0/0 .5/.48 1/1':g='0/.002 .5/.495 1/1':b='0/.006 .5/.505 1/.985',"
             "colorbalance=rs=-.02:bs=.018:rh=.04:bh=-.04",
    "brasa": "eq=contrast=1.08:saturation=1.0,curves=r='0/0 .5/.51 1/1':g='0/0 .5/.475 1/.985':b='0/.006 .5/.455 1/.94',"
             "colorbalance=bs=.015:rh=.03:bh=-.03",
    "ceniza": "eq=contrast=1.07:saturation=.45,curves=r='0/.003 .5/.475 1/.985':g='0/.006 .5/.49 1/.985':b='0/.005 .5/.475 1/.95'",
    "abisal": "eq=contrast=1.06:saturation=.7,curves=r='0/0 .5/.44 1/.97':g='0/.003 .5/.485 1/1':b='0/.008 .5/.515 1/1',"
              "colorbalance=rs=-.02:gs=.004:bs=.014:rh=-.01",
    "ninguno": "null",
}


def salir(texto):
    sys.exit("ERROR: " + texto)


def raiz_repo():
    r = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    return Path(r.stdout.strip() or ".")


def estudio():
    return Path(os.environ.get("DARK_WORLD_DIR") or raiz_repo() / "dark-world")


def ff(*args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode:
        salir("ffmpeg falló:\n" + r.stderr[-2500:])
    return r.stderr


def sonda(ruta):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(ruta)],
                       capture_output=True, text=True)
    if r.returncode:
        salir(f"{ruta} no es un archivo de imagen o video válido: {r.stderr.strip()[-300:]}")
    d = json.loads(r.stdout)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    return dict(ancho=v and v["width"], alto=v and v["height"], fps=v and v["avg_frame_rate"], audio=bool(a),
                dur=float(d["format"].get("duration") or 0))


def cargar(ruta):
    ruta = Path(ruta)
    ruta = ruta if ruta.is_dir() else ruta.parent
    f = ruta / "proyecto.json"
    if not f.exists():
        salir(f"no encuentro {f}")
    try:
        return ruta.resolve(), json.loads(f.read_text())
    except json.JSONDecodeError as e:
        salir(f"{f} no es JSON válido: {e}")


def guardar(ruta, p):
    (ruta / "proyecto.json").write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n")


def es_imagen(f):
    return Path(f).suffix.lower() in IMAGENES


# ---------- guion ----------
def nuevo(a):
    slug = unicodedata.normalize("NFKD", a.titulo).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", slug).strip("-")[:50] or "video"
    ruta = estudio() / a.categoria / f"{datetime.date.today()}_{slug}"
    if ruta.exists():
        salir(f"ya existe {ruta}")
    musica, ambiente, color = PLANTILLAS[a.categoria]
    fases = [("hook", 2.2, "acercar"), ("impacto", 3, "alejar"), ("impacto", 3, "subir"), ("intensidad", 3, "derecha"),
             ("intensidad", 3, "vertigo"), ("epico", 4.5, "alejar"), ("final", 2.8, "acercar")]
    p = dict(titulo=a.titulo, categoria=a.categoria, fecha=str(datetime.date.today()), idea="", fps=24,
             resolucion=[1080, 1920], semilla=7, color=color, bucle=0.5,
             musica=dict(estilo=musica, ganancia=0), ambiente=[dict(tipo=ambiente, ganancia=-13)],
             escenas=[dict(id=f"{i + 1:02d}", fase=f, duracion=d, movimiento=m, generar="imagen", descripcion="",
                           prompt="", fuente=None, sfx=[]) for i, (f, d, m) in enumerate(fases)],
             publicacion=dict(titulo="", descripcion="", texto="", hashtags=[]))
    for d in ("clips", "audio", "salida"):
        (ruta / d).mkdir(parents=True)
    guardar(ruta, p)
    print(ruta)


def cortes(p, ruta):
    """Ajusta las duraciones para que cada corte caiga sobre la música. Devuelve [(ini, fin, fase, escena)]."""
    from sonido import ESTILOS, golpes_de
    m = p.get("musica") or {}
    fps = p.get("fps", 24)
    pulso, golpes = None, []
    if m.get("ajustar", True):
        if m.get("archivo"):
            golpes = [g - m.get("desde", 0) for g in golpes_de(ruta / m["archivo"])]
        elif m.get("estilo"):
            pulso = 60 / ESTILOS[m["estilo"]]["bpm"]
    ini, ideal, out = 0.0, 0.0, []
    for i, e in enumerate(p["escenas"]):
        ideal += e["duracion"]
        fin = ideal
        if pulso:
            fin = max(ini + pulso, round(ideal / pulso) * pulso)
        elif golpes and i < len(p["escenas"]) - 1:
            cerca = min(golpes, key=lambda g: abs(g - ideal))
            fin = cerca if abs(cerca - ideal) <= .35 and cerca > ini + .4 else ideal
        fin = round(fin * fps) / fps
        out.append((ini, fin, e["fase"], e))
        ini = fin
    return out


def problemas(p, ruta, con_fuentes=False):
    from sonido import AMBIENTES, EFECTOS, ESTILOS
    mal = []

    def ver(cond, texto):
        if not cond:
            mal.append(texto)

    def dentro(f):
        return isinstance(f, str) and (ruta / f).resolve().is_relative_to(ruta) and (ruta / f).is_file()
    ver(p.get("categoria") in CATEGORIAS, f"categoria debe ser una de {CATEGORIAS}")
    ver(not (p.get("musica") or {}).get("externa") or not ((p["musica"].get("estilo")) or p["musica"].get("archivo")),
        "musica.externa va sola: el video sale sin música para ponerla en la app")
    ver(p.get("color", "abismo") in COLORES, f"color debe ser uno de {list(COLORES)}")
    m = p.get("musica") or {}
    if m.get("archivo"):
        ver(dentro(m["archivo"]), f"no existe la música {m['archivo']} dentro del proyecto")
        ver(m.get("licencia"), "musica.licencia: di de dónde sale el archivo y qué licencia tiene")
    elif not m.get("externa"):
        ver(m.get("estilo") in ESTILOS, f"musica.estilo debe ser uno de {list(ESTILOS)}")
    escenas = p.get("escenas") or []
    if not escenas:
        return mal + ["no hay escenas"]
    ver(len({e.get("id") for e in escenas}) == len(escenas), "hay escenas con el mismo id")
    orden = [FASES.index(e["fase"]) if e.get("fase") in FASES else -1 for e in escenas]
    ver(-1 not in orden, f"cada fase debe ser una de {FASES}")
    ver(orden == sorted(orden) and set(orden) == set(range(5)), "faltan fases o están desordenadas: " + " > ".join(FASES))
    for s in p.get("ambiente", []) + [s for e in escenas for s in e.get("sfx", [])]:
        tabla = AMBIENTES if s in p.get("ambiente", []) else EFECTOS
        if s.get("archivo"):
            ver(dentro(s["archivo"]), f"no existe el sonido {s['archivo']} dentro del proyecto")
        else:
            ver(s.get("tipo") in tabla, f"sonido '{s.get('tipo')}' desconocido; usa {list(tabla)}")
    propias = {e.get("id") for e in escenas if not e.get("usa")}
    for e in escenas:
        ver(not e.get("usa") or e["usa"] in propias, f"escena {e.get('id')}: usa '{e.get('usa')}' no es una escena con material propio")
        n = f"escena {e.get('id')}: "
        ver(isinstance(e.get("duracion"), (int, float)) and e["duracion"] >= .4, n + "duracion mínima 0.4 s")
        ver(e.get("movimiento", "fijo") in MOVIMIENTOS, n + f"movimiento debe ser uno de {MOVIMIENTOS}")
        ver(e.get("atmosfera") in [None, *ATMOSFERAS], n + f"atmosfera debe ser una de {ATMOSFERAS}")
        ver(.5 <= e.get("exposicion", 1) <= 2, n + "exposicion debe estar entre 0.5 y 2")
        ver(1 <= e.get("zoom", 1) <= 2, n + "zoom debe estar entre 1 y 2")
        ver(e.get("entrada") in [None, *ENTRADAS], n + f"entrada debe ser una de {list(ENTRADAS)}")
        ver(.2 <= e.get("velocidad", 1) <= 4, n + "velocidad debe estar entre 0.2 y 4")
        if e.get("fuente"):
            ver(dentro(e["fuente"]), n + f"no existe {e['fuente']} dentro del proyecto")
            ver((e.get("origen") or {}).get("herramienta"), n + "falta origen.herramienta (usa `traer`)")
        elif con_fuentes:
            mal.append(n + "todavía no tiene clip ni imagen")
        else:
            ver(e.get("prompt") or e.get("usa"), n + "falta el prompt")
    if any("duracion" in x or "musica" in x for x in mal):
        return mal
    linea = cortes(p, ruta)
    total = linea[-1][1]
    minimo = 20 if p["categoria"] == "monstruos" else 15
    ver(minimo <= total <= 35, f"dura {total:.1f} s; debe estar entre {minimo} y 35")
    if p["categoria"] == "monstruos":
        for campo in ("criatura", "barco", "escenario", "biblia"):
            ver(p.get(campo), f"falta '{campo}'")
        for otro, q in otros(ruta):
            for campo in ("criatura", "barco", "escenario"):
                ver(not p.get(campo) or p[campo].strip().lower() != str(q.get(campo, "")).strip().lower(),
                    f"{campo} '{p.get(campo)}' ya salió en {otro}: inventa algo distinto")
    hook = [f for _, f, fase, _ in linea if fase == "hook"]
    ver(not hook or hook[-1] <= 3, "el hook pasa de 3 s: acórtalo")
    if con_fuentes and not mal:
        for a, b, _, e in linea:
            if not es_imagen(e["fuente"]):
                hay = (sonda(ruta / e["fuente"])["dur"] - e.get("desde", 0)) / e.get("velocidad", 1)
                ver(hay >= b - a - .05, f"escena {e['id']}: el clip da {hay:.1f} s y hacen falta {b - a:.1f} s "
                                        "(baja velocidad, desde o duracion)")
    return mal


def otros(ruta):
    for f in sorted(estudio().glob("*/*/proyecto.json")):
        if f.parent.resolve() != ruta:
            yield f.parent.name, json.loads(f.read_text())


def usados(_):
    for nombre, q in otros(None):
        if q.get("criatura"):
            print(f"{nombre}: {q['criatura']} | {q.get('barco')} | {q.get('escenario')}")


def exigir(p, ruta, con_fuentes=False):
    mal = problemas(p, ruta, con_fuentes)
    if mal:
        salir("el proyecto no está listo:\n  - " + "\n  - ".join(mal))


def validar(a):
    ruta, p = cargar(a.proyecto)
    exigir(p, ruta)
    for ini, fin, fase, e in cortes(p, ruta):
        print(f"{e['id']}  {ini:5.2f}-{fin:5.2f}  {fase:<10} {'listo' if e.get('fuente') else 'pendiente: ' + e.get('generar', 'imagen')}")


def pedidos(a):
    """Peticiones para generate_image_batch / generate_video_batch de Higgsfield (no genera nada)."""
    ruta, p = cargar(a.proyecto)
    exigir(p, ruta)
    out = dict(imagenes=[], videos=[])
    for e in p["escenas"]:
        animar = e.get("generar") == "video"
        clave = e.get("fuente") if e.get("fuente") and es_imagen(e["fuente"]) else None
        if e.get("usa") or (e.get("fuente") and not (animar and clave)):
            continue
        prompt = e["prompt"]
        if animar and (clave or not e.get("prompt_clip")):
            # Con el fotograma clave ya aprobado se pide el clip a partir de él.
            q = dict(model="kling2_6", duration=5, sound=False, aspect_ratio="9:16", prompt=e.get("prompt_clip") or prompt)
            if clave and e["origen"].get("trabajo"):
                q["medias"] = [dict(role="start_image", value=e["origen"]["trabajo"])]
            out["videos"].append(dict(index=int(e["id"]), params={**q, **e.get("parametros", {})}))
            continue
        q = dict(model="auto", use_case=USO[p["categoria"]], resolution="2k", aspect_ratio="9:16", prompt=prompt)
        if e.get("con_criatura"):
            q["prompt"] = f"{prompt} The creature: {p['biblia']}"
            if p.get("referencia"):  # job_id de la imagen que fija su aspecto
                q["medias"] = [dict(role="image_references", value=p["referencia"])]
        out["imagenes"].append(dict(index=int(e["id"]), params=q))
    print(json.dumps(out, ensure_ascii=False, indent=2))
    print(f"costo orientativo: {len(out['imagenes']) * .75 + len(out['videos']) * 5:g} créditos "
          "(confírmalo con estimate_*_cost)", file=sys.stderr)


# ---------- material ----------
def pedir(url):
    pet = urllib.request.Request(url, headers={"User-Agent": "dark-world-studio/1.0"})
    for intento in range(4):
        try:
            return urllib.request.urlopen(pet, timeout=90)
        except urllib.error.HTTPError as e:
            espera = e.headers.get("Retry-After") or "10"
            if e.code != 429 or intento == 3 or not espera.isdigit() or int(espera) > 30:
                raise
            time.sleep(int(espera) + 1)


def buscar(a):
    """Videos de Wikimedia Commons con licencia que permite uso comercial y edición (PD, CC0, CC BY)."""
    q = dict(action="query", format="json", generator="search", gsrnamespace=6, gsrlimit=50,
             gsrsearch=f"filetype:video ({a.texto})", prop="videoinfo", viprop="url|size|extmetadata")
    try:
        d = json.load(pedir("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q)))
    except urllib.error.HTTPError as e:
        salir(f"Wikimedia respondió {e.code} ({e.reason})" + (f"; espera {e.headers.get('Retry-After') or '60'} s y repite una vez"
              if e.code == 429 else ""))
    except OSError as e:
        salir(f"no llego a commons.wikimedia.org ({e}). Hay que permitir ese dominio y upload.wikimedia.org "
              "en la red del entorno.")
    hallados = []
    for pag in d.get("query", {}).get("pages", {}).values():
        v = pag["videoinfo"][0]
        meta = {k: re.sub(r"<[^>]+>", "", str(x.get("value", ""))).strip() for k, x in v.get("extmetadata", {}).items()}
        lic = meta.get("LicenseShortName", "")
        libre = re.match(r"(public domain|pd\b|cc0|cc by \d)", lic, re.I)
        if libre and min(v["width"], v["height"]) >= a.minimo:
            hallados.append(dict(titulo=pag["title"][5:], url=v["url"], pagina=v.get("descriptionurl"),
                                 tamano=f"{v['width']}x{v['height']}", segundos=round(v.get("duration", 0)),
                                 licencia=lic, autor=meta.get("Artist", "")[:80]))
    print(json.dumps(hallados, ensure_ascii=False, indent=2))


def traer(a):
    ruta, p = cargar(a.proyecto)
    e = next((e for e in p["escenas"] if e["id"] == a.escena), None) or salir(f"no hay escena {a.escena}")
    ext = Path(urllib.parse.urlparse(a.origen).path).suffix.lower()
    if ext not in IMAGENES | VIDEOS:
        salir(f"extensión '{ext}' no admitida")
    destino = ruta / "clips" / f"{a.escena}{ext}"
    tmp = destino.with_name("nuevo_" + destino.name)
    if a.origen.startswith("https://"):
        try:
            with pedir(a.origen) as r, open(tmp, "wb") as f:
                shutil.copyfileobj(r, f)
        except OSError as err:
            tmp.unlink(missing_ok=True)
            salir(f"no pude descargarlo: {err}")
    elif Path(a.origen).is_file():
        shutil.copy(a.origen, tmp)
    else:
        salir("tiene que ser una URL https o un archivo que exista")
    try:
        s = sonda(tmp)
        if not s["ancho"]:
            salir("el archivo no tiene imagen")
    except SystemExit:
        tmp.unlink()
        raise
    tmp.replace(destino)
    if e.get("fuente") and es_imagen(e["fuente"]) and not es_imagen(destino):
        e["imagen_inicial"] = e["origen"]  # el clip sale de ese fotograma: se conserva su procedencia
    e["fuente"] = f"clips/{destino.name}"
    e["origen"] = {k: v for k, v in dict(herramienta=a.herramienta, modelo=a.modelo, trabajo=a.trabajo, ia=not a.real,
                                         creditos=a.creditos, licencia=a.licencia, autor=a.autor,
                                         pagina=a.pagina).items() if v is not None}
    for otra in p["escenas"]:  # planos que reutilizan este mismo clip
        if otra.get("usa") == a.escena:
            otra["fuente"], otra["origen"] = e["fuente"], e["origen"]
    guardar(ruta, p)
    print(f"escena {a.escena}: {s['ancho']}x{s['alto']}" + ("" if es_imagen(destino) else f", {s['dur']:.1f} s"))


# ---------- imagen ----------
def camara(mov, dur, imagen, sacudida, golpes, semilla, zoom=1, centro=(.5, .5)):
    """Filtro `perspective` con zoom, desplazamiento y giro sub-píxel (sin los saltos de zoompan)."""
    p = f"clip(T/{dur:.4f}\\,0\\,1)"
    s = f"({p}*{p}*(3-2*{p}))"
    k = 1 if imagen else .45  # a un clip que ya se mueve solo se le añade un empujón leve
    base = (1.05 + .02 * sacudida) * zoom
    z = {"acercar": f"{base}+{.24 * k}*{p}", "alejar": f"{base + .28 * k}-{.28 * k}*{p}",
         "vertigo": f"{base}+{.55 * k}*pow({p}\\,2.2)", "caida": f"{base}+{.85 * k}*pow({p}\\,3)"}.get(
             mov, f"{base + (.14 * k if mov != 'fijo' else 0)}")
    giro = {"vertigo": f"{.07 * k}*{s}", "caida": f"{.13 * k}*{s}"}.get(mov, "0")
    lib = .055 * k
    dx = {"izquierda": f"{lib}*(1-2*{p})", "derecha": f"{lib}*(2*{p}-1)"}.get(mov, "0")
    dy = {"subir": f"{lib}*(1-2*{p})", "bajar": f"{lib}*(2*{p}-1)"}.get(mov, "0")
    # respiración de cámara en mano + sacudida que se apaga tras cada golpe
    amp = f"({.0035 * sacudida}" + "".join(
        f"+{.008 * sacudida}*gte(T\\,{g:.3f})*exp(-5*max(0\\,T-{g:.3f}))" for g in golpes) + ")"
    f1, f2 = 1.1 + semilla % 5 * .13, 1.7 + semilla % 3 * .17
    dx += f"+{amp}*(sin({f1}*6.283*T)+.6*sin({f2 * 2.3}*6.283*T+1))"
    dy += f"+{amp}*(cos({f2}*6.283*T)+.6*sin({f1 * 2.9}*6.283*T+2))"
    giro += f"+{amp}*.8*sin({f1 * .9}*6.283*T)"

    margen = .5 - .5 / zoom  # hasta dónde se puede descentrar sin ver el borde
    cx, cy = (min(.5 + margen, max(.5 - margen, c)) for c in centro)

    def punto(sx, sy):
        x = f"W*({cx}+{dx})+({sx}*W/2*cos({giro})-({sy})*H/2*sin({giro}))/({z})"
        y = f"H*({cy}+{dy})+({sx}*W/2*sin({giro})+({sy})*H/2*cos({giro}))/({z})"
        return x, y
    partes = []
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        x, y = punto(sx, sy)
        partes += [f"x{i}='{x}'", f"y{i}='{y}'"]
    return lambda fps, t0: "perspective=" + ":".join(partes).replace("T", f"(on/{fps}+{t0:.4f})") + \
        ":interpolation=cubic:sense=source:eval=frame"


def capa_atmosfera(tipo, dur, fps, destino, semilla):
    """Partículas en gris sobre negro (540x960) para mezclar en modo pantalla."""
    import numpy as np
    W, H = 540, 960
    rng = np.random.default_rng(semilla)
    pr = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r",
                           str(fps), "-i", "-", "-c:v", "libx264", "-crf", "14", "-preset", "veryfast", "-pix_fmt",
                           "yuv420p", str(destino)], stdin=subprocess.PIPE)
    n = {"lluvia": 520, "nieve": 330, "ceniza": 150, "niebla": 0, "plancton": 190}[tipo]
    prof = rng.random(n) ** 2 * .8 + .2  # 1 = cerca
    x, y, f = rng.random(n) * W, rng.random(n) * H, rng.random(n) * 6.28
    vx, vy = {"lluvia": (-260, 2100), "nieve": (-170, 150), "ceniza": (60, -45), "niebla": (0, 0), "plancton": (-16, 22)}[tipo]
    if tipo == "niebla":  # ruido suave periódico que se desplaza a dos velocidades
        def textura(corte):
            r = np.fft.rfft2(rng.standard_normal((H, W * 2)))
            fy, fx = np.fft.fftfreq(H)[:, None], np.fft.rfftfreq(W * 2)[None]
            d = np.sqrt(fy ** 2 + (fx * 2.5) ** 2)
            t = np.fft.irfft2(r * (d > 0) / (d + corte) ** 1.8, (H, W * 2))
            return (t - t.min()) / (t.max() - t.min())
        n1, n2 = textura(.004), textura(.008)
        peso = np.linspace(.25, 1, H)[:, None]
    for i in range(int(round(dur * fps))):
        t = i / fps
        if tipo == "niebla":
            a = np.roll(n1, int(t * 26), 1)[:, :W] * np.roll(n2, -int(t * 41), 1)[:, :W]
            cuadro = np.clip((a - .16) * 2.6, 0, 1) * peso * 120
        else:
            cuadro = np.zeros((H, W))
            px = x + vx * t * prof + (0 if tipo == "lluvia" else 14 * np.sin(1.3 * t + f))
            py = y + vy * t * prof
            largo = 15 if tipo == "lluvia" else 1
            for s in range(largo):  # la lluvia deja estela
                xi = (px + vx / vy * s * 2 * prof).astype(int) % W
                yi = (py + s * 2 * prof).astype(int) % H
                b = prof * {"lluvia": 70, "plancton": 95}.get(tipo, 210)
                np.maximum.at(cuadro, (yi, xi), b)
                if tipo != "lluvia":
                    cerca = prof > .45
                    for ox, oy, q in ((1, 0, .8), (0, 1, .8), (1, 1, .6), (-1, 0, .5), (0, -1, .5)):
                        np.maximum.at(cuadro, ((yi[cerca] + oy) % H, (xi[cerca] + ox) % W), b[cerca] * q)
        pr.stdin.write(cuadro.astype(np.uint8).tobytes())
    pr.stdin.close()
    if pr.wait():
        salir("no pude crear la atmósfera")


def plano(e, ruta, destino, dur, pre, tam, fps, golpes, tmp, rapido):
    """Renderiza una escena a tamaño final. `pre`: segundos previos que se guardan para cerrar el bucle."""
    W, H = tam
    f, v = ruta / e["fuente"], e.get("velocidad", 1)
    total = dur + pre
    img = es_imagen(f)
    if img:
        entrada = ["-loop", "1", "-framerate", fps, "-t", f"{total:.4f}", "-i", f]
        vf = []
    else:
        entrada = ["-ss", f"{max(0, e.get('desde', 0) - pre * v):.4f}", "-t", f"{total * v + .2:.4f}", "-i", f]
        vf = [f"setpts=(PTS-STARTPTS)/{v}"]
        if v < .75 and not rapido:
            vf.append(f"minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1")
        vf.append(f"fps={fps}")
    ext = 1.5 if img and not rapido else 1
    w, h = int(W * ext) // 2 * 2, int(H * ext) // 2 * 2
    foco = min(1, max(0, e.get("foco", .5)))  # qué parte se conserva al recortar material horizontal
    vf += [f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos",
           f"crop={w}:{h}:(iw-ow)*{foco}:(ih-oh)/2", "setsar=1", "format=yuv444p"]
    mover = camara(e.get("movimiento", "fijo"), total, img, e.get("sacudida", 1), golpes, int(e["id"]) if e["id"].isdigit() else 1,
                   e.get("zoom", 1), e.get("centro", (.5, .5)))
    vf += [mover(fps, 0)]
    if ext != 1:
        vf.append(f"scale={W}:{H}:flags=lanczos")
    if e.get("exposicion", 1) != 1:
        vf.append(f"eq=gamma={e['exposicion']}")
    rayos = [r + pre for r in e.get("relampagos", [])]
    if rayos:
        brillo = "+".join(f".38*gte(t\\,{r})*exp(-16*max(0\\,t-{r}))+.3*gte(t\\,{r + .13})*exp(-9*max(0\\,t-{r + .13}))" for r in rayos)
        vf.append(f"eq=brightness='min(.6\\,{brillo})':eval=frame")
    cadena = "[0:v]" + ",".join(vf)
    if e.get("atmosfera"):
        capa = tmp / f"atm_{destino.stem}.mp4"
        capa_atmosfera(e["atmosfera"], total, fps, capa, 11 + len(e["id"]))
        entrada += ["-i", capa]
        cadena += (f",format=gbrp[b];[1:v]scale={W}:{H}:flags=bicubic,gblur=sigma={W / 900:.2f},format=gbrp[a];"
                   f"[b][a]blend=all_mode=screen:all_opacity={e.get('atmosfera_fuerza', .7)}:shortest=1")
    if e.get("entrada"):
        color, seg = ENTRADAS[e["entrada"]]
        cadena += f",fade=t=in:st={pre}:d={seg}:color={color}"
    cadena += ",format=yuv420p[v]"
    ff(*entrada, "-filter_complex", cadena, "-map", "[v]", "-frames:v", round(total * fps), "-r", fps, "-an",
       "-c:v", "libx264", "-crf", 20 if rapido else 10, "-preset", "ultrafast" if rapido else "veryfast", destino)


def montar(a):
    from sonido import banda_sonora
    ruta, p = cargar(a.proyecto)
    exigir(p, ruta, True)
    fps, tam = p.get("fps", 24), p.get("resolucion", [1080, 1920])
    if a.borrador:
        tam = [540, 960]
    linea = cortes(p, ruta)
    total, primera = linea[-1][1], linea[0][3]
    # El bucle funde el final con los instantes previos al primer plano.
    pre = round(min(1, max(0, p.get("bucle", 0))) * fps) / fps
    if pre and not es_imagen(primera["fuente"]):
        v = primera.get("velocidad", 1)
        sobra = sonda(ruta / primera["fuente"])["dur"] - (linea[0][1] + pre) * v
        if primera.get("desde", 0) < pre * v:
            if sobra >= 0:
                primera["desde"] = pre * v
            else:
                pre = 0
                print("aviso: el primer clip no da para fundir el bucle; el video repetirá con corte seco")
    if linea[-1][1] - linea[-1][0] <= pre:
        pre = 0
    (ruta / "audio").mkdir(exist_ok=True)
    (ruta / "salida").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as t, ProcessPoolExecutor(1) as aparte, ThreadPoolExecutor(3) as hilos:
        tmp = Path(t)
        wav = ruta / "audio" / "mezcla.wav"
        sonido = aparte.submit(banda_sonora, p, linea, total, ruta, wav, pre)
        tareas = []
        partes, fase_previa = [], None
        for i, (ini, fin, fase, e) in enumerate(linea):
            extra = pre if i == 0 else 0
            golpes = [extra] if fase in ("hook", "epico", "final") and fase != fase_previa else []
            golpes += [s.get("en", 0) + extra for s in e.get("sfx", []) if s.get("tipo") in ("golpe", "trueno", "ola", "rugido")]
            d = tmp / f"{i:02d}.mp4"
            print(f"escena {e['id']} ({fase}, {fin - ini:.2f} s)", flush=True)
            tareas.append(hilos.submit(plano, e, ruta, d, fin - ini, extra, tam, fps, golpes, tmp, a.borrador))
            partes.append(d)
            fase_previa = fase
        for x in [*tareas, sonido]:
            x.result()
        ganancia = "I=-14:TP=-1.5:LRA=11"
        medida = json.loads(re.findall(r"\{[^{}]+\}", ff("-i", wav, "-af", f"loudnorm={ganancia}:print_format=json", "-f", "null", "-"))[-1])
        norma = f"loudnorm={ganancia}:measured_I={medida['input_i']}:measured_TP={medida['input_tp']}:" \
                f"measured_LRA={medida['input_lra']}:measured_thresh={medida['input_thresh']}:offset={medida['target_offset']},aresample=48000"
        entradas = [x for d in partes for x in ("-i", d)]
        n = len(partes)
        g = f"[0:v]split[p][q];[p]trim=start={pre},setpts=PTS-STARTPTS[c0];[q]trim=end={pre},setpts=PTS-STARTPTS,settb=1/{fps},fps={fps}[cola];" if pre else ""
        orden = "[c0]" + "".join(f"[{i}:v]" for i in range(1, n)) if pre else "".join(f"[{i}:v]" for i in range(n))
        g += f"{orden}concat=n={n}:v=1:a=0,settb=1/{fps},fps={fps}[m];"
        g += f"[m][cola]xfade=transition=fade:duration={pre}:offset={total - pre:.4f}[x];" if pre else "[m]null[x];"
        u = tam[0] / 1080
        grano = p.get("grano", 7)
        g += f"[x]format=gbrp,{COLORES[p.get('color', 'abismo')]},split[s][l];"
        g += f"[l]curves=all='0/0 .6/0 1/1',scale=iw/4:-2,gblur=sigma={5.5 * u:.1f},scale={tam[0]}:{tam[1]}:flags=bicubic[halo];[s][halo]blend=all_mode=screen:all_opacity=.3,"
        g += f"vignette=PI/6.5,unsharp=5:5:.35,noise=alls={grano}:allf=t,format=yuv420p[v]"
        out = ruta / "salida" / ("borrador.mp4" if a.borrador else "master.mp4")
        print("color y montaje final", flush=True)
        ff(*entradas, "-i", wav, "-filter_complex", g, "-map", "[v]", "-map", f"{n}:a", "-af", norma, "-t", f"{total:.4f}",
           "-r", fps, "-c:v", "libx264", "-profile:v", "high", "-crf", 24 if a.borrador else 18,
           "-preset", "veryfast", "-color_primaries", "bt709", "-color_trc", "bt709",
           "-colorspace", "bt709", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", out)
    print(f"{out}  ({total:.2f} s)")


# ---------- entrega ----------
def control(a):
    ruta, p = cargar(a.proyecto)
    v = ruta / "salida" / "master.mp4"
    if not v.exists():
        v = ruta / "salida" / "borrador.mp4"
    if not v.exists():
        salir("monta el video primero")
    s, linea = sonda(v), cortes(p, ruta)
    reg = ff("-i", v, "-vf", "blackdetect=d=0.4:pix_th=0.04,freezedetect=n=0.0005:d=1", "-af", "ebur128=peak=true", "-f", "null", "-")
    lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", reg)[-1])
    pico = float(re.findall(r"Peak:\s+(-?[\d.inf]+) dBFS", reg)[-1])
    luz = ff("-t", "2", "-i", v, "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-an", "-f", "null", "-")
    luz = [float(x) for x in re.findall(r"YAVG=([\d.]+)", luz)]
    pruebas = [
        (s["alto"] * 9 == s["ancho"] * 16 and (s["alto"] >= 1920 or v.name == "borrador.mp4"), f"9:16, {s['ancho']}x{s['alto']}"),
        (15 <= s["dur"] <= 35.1, f"duración {s['dur']:.1f} s"),
        (abs(s["dur"] - linea[-1][1]) < .15, "duración igual a la del guion"),
        (-15.5 <= lufs <= -12.5, f"volumen {lufs} LUFS (objetivo -14)"),
        (pico <= -.5, f"pico {pico} dBTP"),
        (min(luz) >= 22, f"hook visible en un móvil (luz mínima {min(luz):.0f}/255)"),
        ("black_start" not in reg, "sin tramos en negro"),
        ("freeze_start" not in reg, "sin imagen congelada"),
    ]
    hoja = ruta / "salida" / "hoja.jpg"
    momentos = [0.05, *[(i + f) / 2 for i, f, _, _ in linea], s["dur"] - .1]
    with tempfile.TemporaryDirectory() as t:
        for i, m in enumerate(momentos):
            ff("-ss", f"{m:.3f}", "-i", v, "-frames:v", 1, "-vf", "scale=300:-2", f"{t}/{i:02d}.png")
        ff("-i", f"{t}/%02d.png", "-frames:v", 1, "-vf", f"tile={min(5, len(momentos))}x{-(-len(momentos) // 5)}:padding=6", "-q:v", 3, hoja)
    for ok, texto in pruebas:
        print(("OK   " if ok else "FALLA ") + texto)
    print(f"mira la hoja de contactos: {hoja}")
    sys.exit(not all(ok for ok, _ in pruebas))


def publicar(a):
    ruta, p = cargar(a.proyecto)
    v = ruta / "salida" / "master.mp4"
    if not v.exists():
        salir("falta salida/master.mp4: ejecuta montar sin --borrador")
    pub = p.get("publicacion") or {}
    if not (pub.get("titulo") and pub.get("descripcion") and pub.get("hashtags")):
        salir("completa publicacion: titulo, descripcion y hashtags")
    prueba = [e["id"] for e in p["escenas"] if e["origen"]["herramienta"] == "prueba"]
    if prueba:
        salir(f"las escenas {prueba} usan material de prueba; no se publica")
    origenes = [e["origen"] for e in p["escenas"]]
    creditos = sorted({f"{o.get('autor') or 'autor sin indicar'} ({o['licencia']}) {o.get('pagina', '')}".strip()
                       for o in origenes if re.match("cc by", o.get("licencia", ""), re.I)})
    ia = any(o.get("ia", True) for o in origenes)
    md = [f"# {p['titulo']}", ""]
    dest = ruta / "salida" / "publicar"
    dest.mkdir(exist_ok=True)
    hechos = {}
    for nombre, lim in PLATAFORMAS.items():
        propio = {**pub, **pub.get(nombre, {})}
        if len(propio["titulo"]) > lim["titulo"]:
            salir(f"{nombre}: el título pasa de {lim['titulo']} caracteres")
        etiquetas = " ".join("#" + h.lstrip("#") for h in propio["hashtags"][:lim["etiquetas"]])
        f = dest / f"{nombre}.mp4"
        hecho = hechos.get(lim["mbps"])
        if hecho:
            shutil.copy(hecho, f)
        else:
            ff("-i", v, "-c:v", "libx264", "-profile:v", "high", "-preset", "veryfast", "-crf", 17, "-maxrate", f"{lim['mbps']}M", "-bufsize",
               f"{lim['mbps'] * 2}M", "-g", round(p.get("fps", 24) * 2), "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", f)
            hechos[lim["mbps"]] = f
        texto = [propio["titulo"], "", propio["descripcion"]]
        if creditos:
            texto += ["", "Metraje: " + "; ".join(creditos)]
        md += [f"## {nombre}", f"Archivo: `publicar/{f.name}` ({f.stat().st_size / 1e6:.1f} MB)", "", *texto, "", etiquetas, ""]
        if propio.get("texto"):
            md += [f"Primer comentario: {propio['texto']}", ""]
    md += ["## Antes de publicar"]
    if ia:
        md += ["- Activa la etiqueta de contenido creado con IA: YouTube, TikTok, Instagram y Facebook la piden cuando algo sintético parece real."]
    md += ["- No lo presentes como grabación real de un suceso.",
           f"- Música: este video va SIN música. Al publicar, pulsa «Añadir sonido» y elige: {p['musica']['externa']}."
           if p["musica"].get("externa") else
           f"- Música: {(p['musica'].get('licencia') or 'original, sintetizada por el estudio')}.", "", "## Procedencia"]
    md += [f"- Escena {e['id']}: " + ", ".join(f"{k} {x}" for k, x in e["origen"].items()) for e in p["escenas"]]
    (ruta / "salida" / "publicacion.md").write_text("\n".join(md) + "\n")
    print(ruta / "salida" / "publicacion.md")


def lista(_):
    for f in sorted(estudio().glob("*/*/proyecto.json")):
        p = json.loads(f.read_text())
        hechas = sum(bool(e.get("fuente")) for e in p["escenas"])
        estado = "publicable" if (f.parent / "salida/publicacion.md").exists() else \
            "montado" if (f.parent / "salida/master.mp4").exists() else f"{hechas}/{len(p['escenas'])} planos"
        print(f"{p['fecha']}  {p['categoria']:<18} {estado:<12} {p['titulo']}  [{f.parent}]")


def revisar(_):
    faltan = [x for x in ("ffmpeg", "ffprobe") if not shutil.which(x)]
    try:
        import numpy  # noqa: F401
    except ImportError:
        faltan.append("numpy (pip install numpy)")
    if not faltan:
        filtros = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
        faltan = [f"filtro {x} de ffmpeg" for x in ("perspective", "xfade", "loudnorm", "minterpolate", "colorbalance") if f" {x} " not in filtros]
    print("Montaje, música, efectos y color (local, gratis): " + ("FALTA " + ", ".join(faltan) if faltan else "listo"))
    print(f"Proyectos en: {estudio()}")
    print("Generación de imagen y video: conector Higgsfield. Compruébalo con sus herramientas `balance` y `estimate_*_cost`.")
    sys.exit(bool(faltan))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="orden", required=True)
    sub.add_parser("revisar").set_defaults(f=revisar)
    sub.add_parser("lista").set_defaults(f=lista)
    sub.add_parser("usados").set_defaults(f=usados)
    x = sub.add_parser("nuevo")
    x.add_argument("--titulo", required=True)
    x.add_argument("--categoria", required=True, choices=CATEGORIAS)
    x.set_defaults(f=nuevo)
    x = sub.add_parser("buscar")
    x.add_argument("texto")
    x.add_argument("--minimo", type=int, default=720, help="lado corto mínimo en píxeles")
    x.set_defaults(f=buscar)
    x = sub.add_parser("traer")
    x.add_argument("proyecto")
    x.add_argument("escena")
    x.add_argument("origen", help="URL https o archivo")
    x.add_argument("--herramienta", required=True, help="higgsfield, commons, propio, prueba…")
    for o in ("modelo", "trabajo", "licencia", "autor", "pagina"):
        x.add_argument("--" + o)
    x.add_argument("--creditos", type=float)
    x.add_argument("--real", action="store_true", help="metraje real, no generado con IA")
    x.set_defaults(f=traer)
    for nombre, f in (("validar", validar), ("pedidos", pedidos), ("montar", montar), ("control", control), ("publicar", publicar)):
        x = sub.add_parser(nombre)
        x.add_argument("proyecto")
        if nombre == "montar":
            x.add_argument("--borrador", action="store_true", help="540x960 rápido")
        x.set_defaults(f=f)
    a = ap.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
