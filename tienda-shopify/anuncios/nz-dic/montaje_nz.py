#!/usr/bin/env python3
"""Anuncios Nueva Zelanda (dic 16): videos nuevos armados SOLO con clips que ya teníamos.
Formatos "antes vs ahora" de RUTINA (no fotos falsas de resultados) y mañana/noche en pantalla dividida.
Precios = tienda hoy: Retinol 1 jar $24.99 · Smart Ring $59.83.
Uso: python3 montaje_nz.py [clave ...]"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "reprecio")); sys.path.insert(0, os.path.join(A, "retinol-dic"))
from reprecio import card_png
from montaje import text_filter as _tf, esc, B, XB, MED
def text_filter(t, font, size, y, a, b, style):
    if style == "capbox":
        return f"drawtext=fontfile='{font}':text='{esc(t)}':fontsize={size}:fontcolor=white:x=(w-text_w)/2:y={y}:enable='between(t,{a},{b})'"
    return _tf(t, font, size, y, a, b, style)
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
COVER = "drawbox=x=90:y=1568:w=900:h=114:color=0x0E1424@1:t=fill"  # tapa el subtítulo viejo del anillo (ad1)
def C(t, a, b): return (t, XB, 54, 1596, a, b, "capbox")  # subtítulo en la misma barra oscura

# escena: (archivo, inicio, tapar_subtítulo), duración, textos — encuadre original, sin pantalla dividida ni zoom extra
VIDS = {
 "retinol-antes-ahora": ("r", [
   ((f"{V2}/c0.mp4", 0.4, False), 3.4, [T("SOUND FAMILIAR?", 230, 0.1, 3.4, "pill"),
       T("Dry, dull-feeling skin", 1380, 0.2, 3.4), T("every single morning?", 1470, 0.4, 3.4)]),
   ((f"{V2}/c1.mp4", 0.3, False), 3.6, [T("BEFORE", 230, 0.1, 1.8, "pill"), T("4 different creams", 320, 0.1, 1.8),
       T("NOW", 230, 1.8, 3.6, "pill_accent"), T("ONE 3-in-1 jar", 320, 1.8, 3.6),
       T("Retinol · Collagen · Hyaluronic Acid", 425, 1.9, 3.6, "small")]),
   ((f"{H2}/c1.mp4", 0.4, False), 2.8, [T("Morning", 230, 0.1, 2.8)]),
   ((f"{V2}/c2.mp4", 0.4, False), 2.8, [T("Night", 230, 0.1, 2.8), T("Same jar", 330, 0.3, 2.8, "small")]),
   ((f"{V2}/c3.mp4", 0.4, False), 3.6, [T("NOW", 230, 0.1, 3.6, "pill_accent"),
       T("Soft, hydrated-feeling skin", 1380, 0.2, 3.6, size=72), T("Simple routine, 2 minutes", 1470, 0.4, 3.6, "small")]),
   ("CARD", 4.2, None),
 ]),
 "retinol-manana-noche": ("r", [
   ((f"{H2}/c1.mp4", 0.4, False), 3.0, [T("7 AM", 230, 0.1, 3.0, "pill"), T("My morning step", 320, 0.2, 3.0)]),
   ((f"{V2}/c2.mp4", 0.4, False), 3.0, [T("10 PM", 230, 0.1, 3.0, "pill"), T("My night step", 320, 0.2, 3.0)]),
   ((f"{V2}/c1.mp4", 0.3, False), 3.2, [T("Same jar, both times", 240, 0.1, 3.2), T("Rich, silky, never greasy", 345, 0.4, 3.2, "small")]),
   ((f"{H2}/c2.mp4", 0.4, False), 3.2, [T("Retinol + Collagen", 250, 0.2, 3.2), T("+ Hyaluronic Acid", 345, 0.4, 3.2)]),
   ((f"{V2}/c5.mp4", 0.1, False), 3.0, [T("Arrives at your door", 1380, 0.2, 3.0), T("Free shipping", 1470, 0.4, 3.0, "small")]),
   ("CARD", 4.2, None),
 ]),
 "retinol-voz": ("r", [
   ((f"{A}/retinol-dic/kaviro-retinol-A-90day.mp4", 0.0, False), 20.6, []),
   ((f"{V2}/c5.mp4", 0.1, False), 3.0, [T("Arrives at your door", 1380, 0.2, 3.0), T("Free shipping", 1470, 0.4, 3.0, "small")]),
   ((f"{H2}/c2.mp4", 0.4, False), 3.0, [T("Part of my routine now", 250, 0.2, 3.0)]),
   ("CARD", 4.4, None),
 ], f"{A}/reprecio/voz-retinol.mp3"),
 "anillo-antes-ahora": ("g", [
   ((R1, 5.4, True), 3.6, [T("BEFORE", 230, 0.1, 1.8, "pill"), C("I just guessed how I slept", 0.0, 1.8),
       T("NOW", 230, 1.8, 3.6, "pill_accent"), C("My ring tracks it for me", 1.8, 3.6)]),
   ((R1, 1.0, True), 3.4, [C("Your whole day, from your finger", 0.0, 3.4)]),
   ((R1, 10.2, True), 3.4, [C("No screen. No buzzing. So light.", 0.0, 3.4)]),
   ((R1, 15.0, True), 3.6, [C("Steps · activity · heart rate", 0.0, 3.6)]),
   ("CARD", 4.2, None),
 ]),
}
CARDS = {"r": (("1 jar", "Retinol + Collagen + Hyaluronic", "$24.99"), f"{V2}/c4.mp4", 0.6, False),
         "g": (("Smart Ring", "Sleep · steps · heart rate", "$59.83"), R1, 19.9, False)}
TITLE = {"r": "FREE SHIPPING ON EVERY ORDER", "g": "FREE SHIPPING · 30-DAY GUARANTEE"}

def run(c): subprocess.run(c, check=True)

LOOK = "eq=saturation=0.93:contrast=0.97,noise=alls=5:allf=t"
def clip_part(src, ss, cover, dur, out):
    vf = [FULL, "fps=30", LOOK] + ([COVER] if cover else []) + ["format=yuv420p"]
    run(["ffmpeg", "-y", "-v", "error", "-i", src, "-ss", f"{ss}", "-t", f"{dur + 0.1:.2f}", "-an", "-vf", ",".join(vf),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", out])

def seg(k, i, part, dur, texts):
    out = os.path.join(TMP, f"{k}_{i}.mp4"); p = os.path.join(TMP, f"{k}_{i}_raw.mp4")
    clip_part(*part, dur, p)
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-t", f"{dur}", "-vf", ",".join(text_filter(*t) for t in texts) or "null",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def card_seg(k, kind, dur):
    hl, src, ss, flt = CARDS[kind]
    png = os.path.join(TMP, f"card_{k}.png"); card_png(TITLE[kind], hl, [], png)
    p = os.path.join(TMP, f"{k}_cardbg.mp4"); clip_part(src, ss, flt, dur, p)
    out = os.path.join(TMP, f"{k}_card.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-i", p, "-loop", "1", "-i", png, "-t", f"{dur}", "-filter_complex",
         "[1:v]format=rgba,fade=t=in:st=0.15:d=0.3:alpha=1[c];[0:v][c]overlay=0:0[v]", "-map", "[v]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", out])
    return out

def build(k):
    kind, scenes, *vo = VIDS[k]; parts = []
    for i, (p, dur, texts) in enumerate(scenes):
        parts.append((card_seg(k, kind, dur) if p == "CARD" else seg(k, i, p, dur, texts), dur))
    ins = sum([["-i", s] for s, _ in parts], []); fc = []; prev = "[0:v]"; off = 0.0
    for i in range(1, len(parts)):
        off += parts[i - 1][1] - XF
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
    n = len(parts); total = sum(d for _, d in parts) - XF * (n - 1)
    if vo:
        fc.append(f"[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,volume=0.14,afade=t=in:d=0.5,afade=t=out:st={total - 1.2:.2f}:d=1.2[m]")
        fc.append(f"[{n+1}:a]adelay=400|400,volume=1.6,highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[vo]")
        fc.append("[m][vo]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=7[a]")
    else:
        fc.append(f"[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,afade=t=in:d=0.4,afade=t=out:st={total - 1.2:.2f}:d=1.2,volume=0.85[a]")
    out = os.path.join(D, f"kaviro-{k}.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-stream_loop", "-1", "-i", MUSIC] + (["-i", vo[0]] if vo else []) + ["-filter_complex", ";".join(fc),
         "-map", prev, "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out])
    run(["exiftool", "-overwrite_original", "-q",
         "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia", out])
    print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    for k in (sys.argv[1:] or list(VIDS)): build(k)
