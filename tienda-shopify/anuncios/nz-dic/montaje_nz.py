#!/usr/bin/env python3
"""Anuncios Nueva Zelanda (dic 16): videos nuevos armados SOLO con clips que ya teníamos.
Formatos "antes vs ahora" de RUTINA (no fotos falsas de resultados) y mañana/noche en pantalla dividida.
Precios = tienda hoy: Retinol 1 jar $24.99 · Smart Ring $59.83.
Uso: python3 montaje_nz.py [clave ...]"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "reprecio")); sys.path.insert(0, os.path.join(A, "retinol-dic"))
from reprecio import card_png
from montaje import text_filter, B, XB, MED
V2, H2 = f"{A}/retinol-v2", f"{A}/retinol-hallie2"
R1, R2 = f"{A}/ring/kaviro_ring_ad1.mp4", f"{A}/ring/kaviro_ring_ad2.mp4"
MUSIC = f"{V2}/music.mp3"; TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
XF = 0.3
FULL = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"
NOCAP = "crop=864:1536:108:0,scale=1080:1920"   # quita el subtítulo viejo de abajo (anillo ad1)
NOCAP2 = "crop=760:1350:160:0,scale=1080:1920"  # ad2 tiene el subtítulo más arriba
def T(t, y, a, b, style="big", size=None, font=None):
    s = size or {"big": 78, "small": 44, "pill": 46, "pill_accent": 46, "card": 52, "hl": 60}[style]
    f = font or {"big": B, "small": MED}.get(style, XB)
    return (t, f, s, y, a, b, style)

# escena: (lista de (archivo, inicio, filtro) — 1 = pantalla completa, 2 = dividida arriba/abajo), duración, textos
VIDS = {
 "retinol-antes-ahora": ("r", [
   ([(f"{V2}/c0.mp4", 0.3, FULL)], 3.4, [T("BEFORE", 230, 0.1, 3.4, "pill"),
       T("Dry, dull-feeling skin", 1380, 0.2, 3.4), T("every single morning", 1470, 0.4, 3.4)]),
   ([(f"{V2}/c1.mp4", 0.2, FULL)], 3.2, [T("Then I switched to", 240, 0.1, 3.2), T("ONE 3-in-1 cream", 335, 0.3, 3.2),
       T("Retinol · Collagen · Hyaluronic Acid", 440, 0.6, 3.2, "small")]),
   ([(f"{H2}/c1.mp4", 0.3, FULL), (f"{H2}/c2.mp4", 0.3, FULL)], 3.6,
       [T("MORNING", 60, 0.1, 3.6, "pill"), T("NIGHT", 1020, 0.1, 3.6, "pill"), T("Same jar", 1780, 0.5, 3.6, "small")]),
   ([(f"{V2}/c3.mp4", 0.3, FULL)], 3.6, [T("NOW", 230, 0.1, 3.6, "pill_accent"),
       T("Soft, hydrated-feeling skin", 1380, 0.2, 3.6, size=72), T("Simple routine, 2 minutes", 1470, 0.4, 3.6, "small")]),
   ("CARD", 4.2, None),
 ]),
 "retinol-manana-noche": ("r", [
   ([(f"{H2}/c1.mp4", 0.2, FULL), (f"{V2}/c2.mp4", 0.2, FULL)], 3.8,
       [T("7 AM", 60, 0.1, 3.8, "pill"), T("10 PM", 1020, 0.1, 3.8, "pill"), T("My whole skincare routine", 860, 0.3, 3.8, "small")]),
   ([(f"{V2}/c1.mp4", 0.3, FULL)], 3.2, [T("Rich, silky, never greasy", 1420, 0.2, 3.2, size=72)]),
   ([(f"{H2}/c3.mp4", 0.3, FULL), (f"{H2}/c0.mp4", 0.3, FULL)], 3.6,
       [T("Retinol + Collagen", 860, 0.2, 3.6, "small"), T("+ Hyaluronic Acid", 930, 0.3, 3.6, "small")]),
   ([(f"{V2}/c5.mp4", 0.0, FULL)], 3.0, [T("Arrives at your door", 1380, 0.2, 3.0), T("Free shipping", 1470, 0.4, 3.0, "small")]),
   ("CARD", 4.2, None),
 ]),
 "anillo-antes-ahora": ("g", [
   ([(R1, 5.2, NOCAP)], 3.4, [T("BEFORE", 230, 0.1, 3.4, "pill"), T("Guessing how I slept", 1400, 0.2, 3.4)]),
   ([(R2, 10.0, NOCAP2)], 3.4, [T("NOW", 230, 0.1, 3.4, "pill_accent"), T("My ring tracks my sleep", 1400, 0.2, 3.4, size=72)]),
   ([(R1, 0.4, NOCAP), (R1, 15.0, NOCAP)], 3.8,
       [T("Day", 60, 0.1, 3.8, "pill"), T("Workout", 1020, 0.1, 3.8, "pill"), T("Steps · activity · heart rate", 1780, 0.4, 3.8, "small")]),
   ([(R1, 10.0, NOCAP)], 3.2, [T("No screen. No buzzing.", 1380, 0.2, 3.2, size=72), T("So light you forget it's there", 1470, 0.4, 3.2, "small")]),
   ([(R2, 15.0, NOCAP2)], 3.0, [T("Black · Silver · Gold", 1400, 0.2, 3.0, size=72)]),
   ("CARD", 4.2, None),
 ]),
}
CARDS = {"r": (("1 jar", "Retinol + Collagen + Hyaluronic", "$24.99"), f"{V2}/c4.mp4", 1.0, FULL),
         "g": (("Smart Ring", "Sleep · steps · heart rate", "$59.83"), R1, 20.2, NOCAP)}
TITLE = {"r": "FREE SHIPPING ON EVERY ORDER", "g": "FREE SHIPPING · 30-DAY GUARANTEE"}

def run(c): subprocess.run(c, check=True)

def clip_part(src, ss, flt, dur, h, out):
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss}", "-i", src, "-t", f"{dur + 0.1:.2f}", "-an", "-vf",
         f"{flt},scale=1080:{h}:force_original_aspect_ratio=increase,crop=1080:{h},fps=30,setpts=PTS-STARTPTS,format=yuv420p",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", out])

def seg(k, i, parts, dur, texts):
    out = os.path.join(TMP, f"{k}_{i}.mp4")
    srcs = []
    for j, (src, ss, flt) in enumerate(parts):
        p = os.path.join(TMP, f"{k}_{i}_{j}.mp4"); clip_part(src, ss, flt, dur, 1920 if len(parts) == 1 else 960, p); srcs.append(p)
    ins = sum([["-i", s] for s in srcs], [])
    base = "[0:v]null[b]" if len(srcs) == 1 else "[0:v][1:v]vstack[s];[s]drawbox=x=0:y=956:w=1080:h=8:color=white:t=fill[b]"
    fc = f"{base};[b]{','.join(text_filter(*t) for t in texts)}[v]"
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-t", f"{dur}", "-filter_complex", fc, "-map", "[v]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def card_seg(k, kind, dur):
    hl, src, ss, flt = CARDS[kind]
    png = os.path.join(TMP, f"card_{k}.png"); card_png(TITLE[kind], hl, [], png)
    p = os.path.join(TMP, f"{k}_cardbg.mp4"); clip_part(src, ss, flt, dur, 1920, p)
    out = os.path.join(TMP, f"{k}_card.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-loop", "1", "-i", png, "-t", f"{dur}", "-filter_complex",
         "[1:v]format=rgba,fade=t=in:st=0.15:d=0.3:alpha=1[c];[0:v][c]overlay=0:0[v]", "-map", "[v]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def build(k):
    kind, scenes = VIDS[k]; parts = []
    for i, (p, dur, texts) in enumerate(scenes):
        parts.append((card_seg(k, kind, dur) if p == "CARD" else seg(k, i, p, dur, texts), dur))
    ins = sum([["-i", s] for s, _ in parts], []); fc = []; prev = "[0:v]"; off = 0.0
    for i in range(1, len(parts)):
        off += parts[i - 1][1] - XF
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
    n = len(parts); total = sum(d for _, d in parts) - XF * (n - 1)
    fc.append(f"[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,afade=t=in:d=0.4,afade=t=out:st={total - 1.2:.2f}:d=1.2,volume=0.85[a]")
    out = os.path.join(D, f"kaviro-{k}.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-stream_loop", "-1", "-i", MUSIC, "-filter_complex", ";".join(fc),
         "-map", prev, "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
    run(["exiftool", "-overwrite_original", "-q",
         "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia", out])
    print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    for k in (sys.argv[1:] or list(VIDS)): build(k)
