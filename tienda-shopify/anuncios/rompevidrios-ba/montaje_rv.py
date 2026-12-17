#!/usr/bin/env python3
"""Anuncios Bosnia (dic 17): martillo rompe vidrios + cortador de cinturón, textos en bosnio.
Fotos de estilo móvil generadas con la referencia real del producto (gen/), etiqueta IA en los archivos.
Oferta real de la tienda: 1 komad 32 KM ($16.99) · 2 komada 49 KM (descuento automático 23.5 %, mercado Global).
Honesto: sirve para cristales LATERALES (templados), no para el parabrisas.
Uso: python3 montaje_rv.py [clave ...]   ·   python3 montaje_rv.py fotos"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "reprecio")); sys.path.insert(0, os.path.join(A, "retinol-dic"))
import inspect, reprecio
_src = inspect.getsource(reprecio.card_png).replace('SHOP NOW  ·  kavirostore.store', 'KUPI SADA  ·  kavirostore.store')
exec(_src, reprecio.__dict__); card_png = reprecio.__dict__['card_png']
from montaje import text_filter, B, XB, MED
G = os.path.join(D, "gen"); MUSIC = f"{A}/retinol-v2/music.mp3"
TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
XF = 0.25
AI = "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"

def T(t, y, a, b, style="big", size=None):
    s = size or {"big": 74, "small": 50, "pill": 46, "pill_accent": 50}[style]
    return (t, {"big": B, "small": MED}.get(style, XB), s, y, a, b, style)

VIDS = {
 "rv-jedan-pritisak": [
   ("g3", 3.0, [T("Vrata se ne otvaraju?", 200, 0.1, 3.0, size=70), T("Jedan pritisak u ugao bočnog stakla", 1620, 0.4, 3.0, "small", size=44)]),
   ("g5", 2.8, [T("Pojas se zaglavio?", 200, 0.1, 2.8), T("Skriveni nož ga presiječe", 1620, 0.3, 2.8, "small")]),
   ("g0", 2.6, [T("Stane u jednu ruku", 200, 0.1, 2.6), T("Aluminij · 9 cm", 1620, 0.3, 2.6, "small")]),
   ("g1", 2.6, [T("Uvijek na dohvat ruke", 200, 0.1, 2.6, size=70)]),
   ("g2", 2.6, [T("Ili na privjesku za ključeve", 200, 0.1, 2.6, size=64)]),
   ("CARD", 4.4, None),
 ],
 "rv-poklon-vozacu": [
   ("g7", 3.0, [T("Za mladog vozača", 200, 0.1, 3.0), T("u tvojoj porodici", 290, 0.25, 3.0, size=64)]),
   ("g6", 2.8, [T("Za svaki auto", 200, 0.1, 2.8), T("Mama, tata, ti", 1620, 0.3, 2.8, "small")]),
   ("g3", 2.8, [T("Razbija bočno staklo", 200, 0.1, 2.8, size=70), T("Jedan pritisak u ugao", 1620, 0.3, 2.8, "small")]),
   ("g5", 2.6, [T("+ nož za pojas", 200, 0.1, 2.6)]),
   ("g0", 2.4, [T("Crni ili crveni", 200, 0.1, 2.4)]),
   ("CARD", 4.4, None),
 ],
}
CARD = (("2 komada", "Uštedi 15 KM", "49 KM"), [("1 komad", "32 KM")], "g1")

def run(c): subprocess.run(c, check=True)

def frame(g, dur, out, dark=False):
    """foto vertical a pantalla completa, movimiento de cámara en mano muy leve (sin zoom fuerte)"""
    p = os.path.join(G, f"{g}.png")
    fc = (f"[0:v]scale=1188:2112,crop=1080:1920:'54+20*sin(t*0.9)':'96-60*t/{dur}',fps=30,"
          f"eq=saturation=0.97{':brightness=-0.22' if dark else ''},noise=alls=5:allf=t,format=yuv420p[v]")
    fc = fc.replace(",format=yuv420p[v]", "[b];[b][1:v]overlay=0:0,format=yuv420p[v]")
    run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", "30", "-t", f"{dur + 0.1:.2f}", "-i", p,
         "-i", os.path.join(D, "grad.png"), "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", out])

def seg(k, i, g, dur, texts):
    p = os.path.join(TMP, f"{k}_{i}_raw.mp4"); out = os.path.join(TMP, f"{k}_{i}.mp4")
    frame(g, dur, p)
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-t", f"{dur}", "-vf", ",".join(text_filter(*t) for t in texts),
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def card_seg(k, dur):
    hl, rows, g = CARD
    png = os.path.join(TMP, f"card_{k}.png"); card_png("BESPLATNA DOSTAVA", hl, rows, png)
    p = os.path.join(TMP, f"{k}_cardbg.mp4"); frame(g, dur, p, dark=True)
    out = os.path.join(TMP, f"{k}_card.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-loop", "1", "-i", png, "-t", f"{dur}", "-filter_complex",
         "[1:v]format=rgba,fade=t=in:st=0.1:d=0.3:alpha=1[c];[0:v][c]overlay=0:0[v]", "-map", "[v]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def build(k):
    parts = [(card_seg(k, d) if g == "CARD" else seg(k, i, g, d, t), d) for i, (g, d, t) in enumerate(VIDS[k])]
    ins = sum([["-i", s] for s, _ in parts], []); fc = []; prev = "[0:v]"; off = 0.0
    for i in range(1, len(parts)):
        off += parts[i - 1][1] - XF
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
    n = len(parts); total = sum(d for _, d in parts) - XF * (n - 1)
    fc.append(f"[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,afade=t=in:d=0.4,afade=t=out:st={total - 1.2:.2f}:d=1.2,volume=0.85[a]")
    out = os.path.join(D, f"kaviro-{k}.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-stream_loop", "-1", "-i", MUSIC, "-filter_complex", ";".join(fc),
         "-map", prev, "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-maxrate", "7M", "-bufsize", "14M",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out])
    run(["exiftool", "-overwrite_original", "-q", AI, out]); print("ok", out, f"{total:.1f}s")

FOTOS = {"puca": ("g8", "Jedan pritisak i staklo puca"), "stanje": ("g3", "Jedan pritisak u ugao"), "pojas": ("g5", "Pojas se zaglavio?"),
         "kljucevi": ("g2", "Uvijek uz tvoje ključeve"), "porodica": ("g7", "Poklon za mladog vozača")}

def fotos():
    from PIL import Image, ImageDraw, ImageFont
    os.makedirs(os.path.join(D, "fotos"), exist_ok=True)
    for k, (g, head) in FOTOS.items():
        im = Image.open(os.path.join(G, f"{g}.png")).convert("RGB")
        w, h = im.size; ch = int(w * 5 / 4); im = im.crop((0, (h - ch) // 2, w, (h - ch) // 2 + ch)).resize((1080, 1350), Image.LANCZOS)
        d = ImageDraw.Draw(im, "RGBA")
        fH = ImageFont.truetype(XB, 62); tw = d.textlength(head, font=fH)
        d.rounded_rectangle(((1080 - tw) / 2 - 30, 48, (1080 + tw) / 2 + 30, 146), 49, fill=(11, 18, 32, 215))
        d.text(((1080 - tw) / 2, 61), head, font=fH, fill="white")
        y = 1150; d.rounded_rectangle((50, y, 1030, y + 150), 36, fill=(255, 255, 255, 242))
        fA, fB, fP = ImageFont.truetype(XB, 48), ImageFont.truetype(MED, 32), ImageFont.truetype(XB, 60)
        d.text((88, y + 18), "1 + 1 GRATIS · 55 KM", font=fA, fill=(11, 18, 32))
        d.text((88, y + 82), "Platiš 1, dobiješ 2 · Besplatna dostava", font=fB, fill=(60, 66, 80))
        t = "AKCIJA"; pw = d.textlength(t, font=ImageFont.truetype(XB, 40))
        d.rounded_rectangle((1030 - 36 - pw - 44, y + 44, 1030 - 26, y + 108), 30, fill=(255, 79, 46))
        d.text((1030 - 36 - pw - 22, y + 52), t, font=ImageFont.truetype(XB, 40), fill="white")
        out = os.path.join(D, "fotos", f"kaviro-rv-foto-{k}.jpg"); im.save(out, quality=92)
        run(["exiftool", "-overwrite_original", "-q", AI, out]); print("ok", out)

if __name__ == "__main__":
    args = sys.argv[1:] or (list(VIDS) + ["fotos"])
    for k in args: fotos() if k == "fotos" else build(k)
