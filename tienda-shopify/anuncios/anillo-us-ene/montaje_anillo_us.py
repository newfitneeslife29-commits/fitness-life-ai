#!/usr/bin/env python3
"""Smart Ring · US · enero: anuncio estilo marca tecnológica premium.
Clips nuevos de Higgsfield (fotograma clave con la foto real del anillo -> grok_video_v15_lite) + el clip del corredor
que ya teníamos (ring/kaviro_ring_ad1.mp4). Voz en inglés americano (Hallie, ElevenLabs v4) + música electrónica.
Cierre de marca sin precio (KAVIRO · kavirostore.store); · envío gratis · garantía 30 días · app gratis sin suscripción.
Uso: python3 montaje_anillo_us.py"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "reprecio")); sys.path.insert(0, os.path.join(A, "retinol-dic"))
from montaje import text_filter, B, XB, MED
C = os.path.join(D, "clips"); TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
GRAD = os.path.join(A, "rompevidrios-ba", "grad.png")
RUNNER = os.path.join(A, "ring", "kaviro_ring_ad1.mp4")
VO, MUSIC = os.path.join(C, "vo.mp3"), os.path.join(C, "music.mp3")
AI = "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
FULL = "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920"
NOCAP = "crop=864:1536:108:0,scale=1080:1920:flags=lanczos"  # quita el subtítulo viejo del clip del corredor

def T(t, y, a, b, style="big", size=None, font=None):
    s = size or {"big": 80, "small": 46, "pill": 44, "pill_accent": 46}[style]
    return (t, font or {"big": B, "small": MED}.get(style, XB), s, y, a, b, style)

# frases de vo.mp3 (inicio, fin) según silencedetect
PH = {"hook": (0.0, 2.27), "light": (2.83, 7.25), "sleep": (7.69, 8.65), "heart": (9.19, 9.84),
      "steps": (10.29, 13.21), "app": (13.71, 17.71), "control": (18.07, 19.64), "today": (20.27, 21.60)}

# (archivo, desde, filtro, duración, textos, [(frase, momento en el segmento)])
SEGS = [
 ("r1_hook.mp4", 0.0, FULL, 3.0, [T("Your health.", 250, 0.15, 3.0, size=88), T("At your fingertips.", 355, 1.0, 3.0, size=88)], [("hook", 0.25)]),
 ("r2_coffee.mp4", 0.2, FULL, 4.3, [T("No screen. No buzzing.", 250, 0.05, 2.0, size=72),
                                    T("So light, you forget", 250, 2.0, 4.3, size=72), T("you're wearing it", 345, 2.0, 4.3, size=72)], [("light", 0.0)]),
 ("r4_sleep.mp4", 0.3, FULL, 2.2, [T("SLEEP", 250, 0.05, 2.2, "pill", size=54)], [("sleep", 0.2)]),
 ("r3_sensor.mp4", 0.5, FULL, 1.9, [T("HEART RATE", 250, 0.05, 1.9, "pill", size=54)], [("heart", 0.15)]),
 (RUNNER, 15.0, NOCAP, 3.2, [T("STEPS & ACTIVITY", 250, 0.05, 3.2, "pill", size=54), T("Day and night", 1560, 1.6, 3.2, "small", size=50)], [("steps", 0.1)]),
 ("r6_phone.mp4", 0.0, FULL, 4.6, [T("Free app", 250, 0.1, 4.6, size=80), T("No monthly subscription", 1560, 2.4, 4.6, "small", size=50)], [("app", 0.2)]),
 ("r7_hero.mp4", 0.0, FULL, 4.6, [T("Take control", 250, 0.15, 2.3, size=86), T("of your wellness.", 355, 0.15, 2.3, size=86),
                                  T("Discover yours today.", 300, 2.3, 4.6, size=80)], [("control", 0.2), ("today", 2.4)]),
 ("CARD", 0, None, 4.4, None, []),
]

def run(c): subprocess.run(c, check=True)

def seg(i, src, ss, flt, dur, texts):
    out = os.path.join(TMP, f"s{i}.mp4"); src = src if os.path.isabs(src) else os.path.join(C, src)
    vf = (f"[0:v]{flt},fps=30,eq=saturation=1.02:contrast=1.03,noise=alls=2:allf=t[b];[b][1:v]overlay=0:0"
          + ("," + ",".join(text_filter(*t) for t in texts) if texts else "") + ",format=yuv420p[v]")
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss}", "-t", f"{dur + 0.05}", "-i", src, "-i", GRAD, "-filter_complex", vf,
         "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-t", f"{dur}", out])
    return out

BRAND = [T("K A V I R O", 330, 0.15, 9, size=120, font=B), T("SMART RING", 490, 0.5, 9, "small", size=44),
         T("SHOP NOW  ·  kavirostore.store", 1640, 0.9, 9, "pill_accent", size=46),
         T("Free shipping · 30-day guarantee", 1760, 1.2, 9, "small", size=38)]

def card(i, dur):
    """cierre de marca (sin precio): última imagen de la toma final, oscurecida, con el nombre de la tienda"""
    out = os.path.join(TMP, f"s{i}.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-ss", "4.9", "-i", os.path.join(C, "r7_hero.mp4"), "-i", GRAD, "-t", f"{dur}",
         "-filter_complex", f"[0:v]{FULL},tpad=stop_mode=clone:stop_duration={dur},eq=brightness=-0.10,"
         f"zoompan=z='1+0.0006*on':d=1:s=1080x1920:fps=30[b];[b][1:v]overlay=0:0,"
         + ",".join(text_filter(*t) for t in BRAND) + ",format=yuv420p[v]",
         "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-t", f"{dur}", out])
    return out

def build():
    parts, vo, t0 = [], [], 0.0
    for i, (src, ss, flt, dur, texts, phr) in enumerate(SEGS):
        parts.append(card(i, dur) if src == "CARD" else seg(i, src, ss, flt, dur, texts))
        vo += [(p, t0 + at) for p, at in phr]; t0 += dur
    total, n = t0, len(parts)
    ins = sum([["-i", p] for p in parts], []) + ["-i", MUSIC, "-i", VO]
    fc = ["".join(f"[{i}:v]" for i in range(n)) + f"concat=n={n}:v=1:a=0[v]",
          f"[{n + 1}:a]asplit={len(vo)}" + "".join(f"[s{j}]" for j in range(len(vo)))]
    for j, (p, t) in enumerate(vo):
        a, b = PH[p]
        fc.append(f"[s{j}]atrim={max(a - 0.05, 0):.2f}:{b + 0.1:.2f},asetpts=PTS-STARTPTS,afade=t=out:st={b - a + 0.05:.2f}:d=0.08,"
                  f"adelay={int(t * 1000)}|{int(t * 1000)},volume=1.5[p{j}]")
    fc.append("".join(f"[p{j}]" for j in range(len(vo))) + f"amix=inputs={len(vo)}:normalize=0,apad,atrim=0:{total},"
              "highpass=f=70,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[voz]")
    fc.append("[voz]asplit[voz1][vsc]")
    fc.append(f"[{n}:a]atrim=0:{total},asetpts=PTS-STARTPTS,volume=0.8,afade=t=in:d=0.3,afade=t=out:st={total - 1.2:.2f}:d=1.2[mus]")
    fc.append("[mus][vsc]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=400[mduck]")
    fc.append("[mduck][voz1]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]")
    out = os.path.join(D, "kaviro-anillo-us-premium.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-maxrate", "9M", "-bufsize", "18M", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", f"{total}", out])
    run(["exiftool", "-overwrite_original", "-q", AI, out]); print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    build()
