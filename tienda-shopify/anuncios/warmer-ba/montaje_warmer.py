#!/usr/bin/env python3
"""Anuncios Bosnia y Herzegovina (dic 17): calentadores de manos magnéticos (set de 2), textos en bosnio.
Solo con las fotos que ya tiene el producto en Shopify (src/). Sin zoom fuerte: foto completa sobre fondo
desenfocado y un acercamiento muy leve (3 %).
Precio = lo que ve un cliente en Bosnia: 66 KM ($34.99 en la tienda). Colores reales: negro y rosa.
Uso: python3 montaje_warmer.py [clave ...]"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "reprecio")); sys.path.insert(0, os.path.join(A, "retinol-dic"))
import inspect, reprecio
_src = inspect.getsource(reprecio.card_png).replace('SHOP NOW  ·  kavirostore.store', 'KUPI SADA  ·  kavirostore.store')
exec(_src, reprecio.__dict__); card_png = reprecio.__dict__['card_png']
from montaje import text_filter, B, XB, MED
S = os.path.join(D, "src"); MUSIC = f"{A}/retinol-v2/music.mp3"
TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
XF = 0.3

def T(t, y, a, b, style="big", size=None):
    s = size or {"big": 76, "small": 50, "pill": 46, "pill_accent": 46}[style]
    return (t, {"big": B, "small": MED}.get(style, XB), s, y, a, b, style)

# imagen: (archivo, recorte x,y,w,h o None)
BUS = ("kaviro-warmer-busstop.png", None)
GAME = ("kaviro-warmer-game.png", None)
MAG = ("kaviro-warmer-magnet.png", None)
SPLIT = ("S75ed87ba5c704449bdecb075e917079fs.webp", (0, 200, 800, 600))     # sin textos en inglés
CHEEK = ("S0f1491b90e02471181265b4b1096a212b.webp", (345, 90, 455, 710))    # sin texto ni icono
BOXB = ("Sfa6ecd4043c643a3a299f37e22f496886.webp", (0, 110, 1000, 890))      # caja + negros, sin título
BOXP = ("S673af994ff654a52b50baa937923b0b1o.webp", (0, 100, 877, 779))       # caja + rosas, sin título

VIDS = {
 "grijac-hladne-ruke": [
   (BUS, 3.2, [T("Hladne ruke?", 120, 0.1, 3.2), T("Na stanici, svako jutro", 1690, 0.3, 3.2, "small")]),
   (MAG, 3.2, [T("2 grijača u setu", 120, 0.1, 3.2), T("Spajaju se magnetom", 1690, 0.3, 3.2, "small")]),
   (SPLIT, 3.0, [T("Razdvoji ih", 150, 0.1, 3.0), T("Jedan za svaku ruku", 1640, 0.3, 3.0, "small")]),
   (GAME, 3.2, [T("3 nivoa topline", 120, 0.1, 3.2), T("Utakmica · posao · šetnja", 1690, 0.3, 3.2, "small")]),
   (BOXB, 3.0, [T("Punjivi preko USB-a", 150, 0.1, 3.0), T("Bez jednokratnih grijača", 1640, 0.3, 3.0, "small")]),
   ("CARD", 4.2, None),
 ],
 "grijac-poklon": [
   (BOXP, 3.2, [T("Poklon koji grije", 150, 0.1, 3.2), T("Za Novu godinu", 1640, 0.3, 3.2, "small")]),
   (CHEEK, 3.2, [T("Za nekoga kome je", 110, 0.1, 3.2, size=68), T("uvijek hladno", 195, 0.2, 3.2, size=68)]),
   (MAG, 3.0, [T("Dva grijača, jedan magnet", 120, 0.1, 3.0, size=66), T("Uvijek zajedno u džepu", 1690, 0.3, 3.0, "small")]),
   (BUS, 3.0, [T("Brzo se zagrije", 120, 0.1, 3.0), T("Punjivi preko USB-a", 1690, 0.3, 3.0, "small")]),
   (BOXB, 1.9, [T("Crna", 150, 0.1, 1.9)]),
   (BOXP, 1.9, [T("ili roze", 150, 0.0, 1.9)]),
   ("CARD", 4.2, None),
 ],
}
CARD = (("2 grijača", "Punjivi · 3 nivoa topline", "66 KM"), MAG)

def run(c): subprocess.run(c, check=True)

def frame(img, dur, out, dark=False):
    """foto completa centrada sobre la misma foto desenfocada; acercamiento muy leve"""
    f, crop = img; p = os.path.join(S, f)
    cr = f"crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]}," if crop else ""
    fc = (f"[0:v]{cr}format=rgb24,split[a][b];"
          f"[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=40:2,eq=brightness=-0.12{',eq=brightness=-0.25' if dark else ''}[bg];"
          f"[b]scale=1080:1350:force_original_aspect_ratio=decrease,scale=w='trunc(iw*(1+0.03*t/{dur})/2)*2':h=-2:eval=frame[fg0];[fg0]crop='min(iw,1080)':ih[fg];"
          f"[bg][fg]overlay=(W-w)/2:(H-h)/2,fps=30,eq=saturation=0.95,noise=alls=4:allf=t,format=yuv420p[v]")
    run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", "30", "-t", f"{dur + 0.1:.2f}", "-i", p,
         "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", out])

def seg(k, i, img, dur, texts):
    p = os.path.join(TMP, f"{k}_{i}_raw.mp4"); out = os.path.join(TMP, f"{k}_{i}.mp4")
    frame(img, dur, p)
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-t", f"{dur}", "-vf", ",".join(text_filter(*t) for t in texts),
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def card_seg(k, dur):
    hl, img = CARD
    png = os.path.join(TMP, f"card_{k}.png"); card_png("BESPLATNA DOSTAVA", hl, [], png)
    p = os.path.join(TMP, f"{k}_cardbg.mp4"); frame(img, dur, p, dark=True)
    out = os.path.join(TMP, f"{k}_card.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-loop", "1", "-i", png, "-t", f"{dur}", "-filter_complex",
         "[1:v]format=rgba,fade=t=in:st=0.15:d=0.3:alpha=1[c];[0:v][c]overlay=0:0[v]", "-map", "[v]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def build(k):
    parts = [(card_seg(k, d) if img == "CARD" else seg(k, i, img, d, t), d) for i, (img, d, t) in enumerate(VIDS[k])]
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
    run(["exiftool", "-overwrite_original", "-q",
         "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia", out])
    print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    for k in (sys.argv[1:] or list(VIDS)): build(k)
