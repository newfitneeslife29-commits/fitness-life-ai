#!/usr/bin/env python3
"""Smart Ring · US · 7 variantes nuevas para Meta, hechas SOLO con material que ya teníamos (0 créditos).
Grupo A (marca/producto): A2 24 horas · A3 sin suscripción · A4 colores y tallas  (A1 = kaviro-anillo-us-premium.mp4)
Grupo B (ganchos rápidos): B1 POV 10 s · B2 3 razones · B3 ajuste en la mano · B4 qué mide (fotos + voz)
Uso: python3 montaje_variantes.py [A2 A3 ...]"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
sys.path.insert(0, os.path.join(A, "retinol-dic"))
from montaje import text_filter, B, XB, MED
C, C1, F = os.path.join(D, "clips"), os.path.join(D, "clips-v1"), os.path.join(D, "fotos")
TMP = os.path.join(D, "tmp"); OUT = os.path.join(D, "variantes"); os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
GRAD = os.path.join(A, "rompevidrios-ba", "grad.png")
VO = os.path.join(C, "vo.mp3"); M1 = os.path.join(C, "music.mp3"); M2 = os.path.join(C1, "music2.mp3")
AI = "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
FULL = "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920"
UNBOX = "crop=765:1360:157:0,scale=1080:1920:flags=lanczos"          # deja fuera los subtítulos viejos del unboxing
PH = {"hook": (0.0, 2.27), "light": (2.83, 7.25), "sleep": (7.69, 8.65), "heart": (9.19, 9.84),
      "steps": (10.29, 13.21), "app": (13.71, 17.71), "control": (18.07, 19.64), "today": (20.27, 21.60)}

def T(t, y, a, b, style="big", size=None, font=None):
    s = size or {"big": 80, "small": 46, "pill": 50, "pill_accent": 46, "card": 50, "hl": 54}[style]
    return (t, font or {"big": B, "small": MED}.get(style, XB), s, y, a, b, style)

def V(src, ss, dur, texts, flt=FULL, vo=()):      # toma de video
    return ("v", src, ss, dur, texts, flt, list(vo))
def P(img, dur, texts, vo=()):                    # foto con zoom lento
    return ("p", img, 0, dur, texts, None, list(vo))
def K(dur, price=False):                          # cierre de marca
    return ("k", None, 0, dur, None, None, [])

def card_texts(price):
    t = [T("K A V I R O", 330, 0.15, 9, size=120, font=B), T("SMART RING", 490, 0.5, 9, "small", size=44)]
    if price: t.append(T(OFFER_CARD, 1530, 0.7, 9, "card", size=50))
    t += [T("SHOP NOW  ·  kavirostore.store", 1650, 0.9, 9, "pill_accent", size=46),
          T("Free shipping · 30-day guarantee", 1770, 1.2, 9, "small", size=38)]
    return t

# Oferta mostrada en los cierres. Uso: OFERTA=2x python3 montaje_variantes.py  (salida con sufijo -2x)
OFFER = os.environ.get("OFERTA", "")
if OFFER == "2x":
    OFFER_CARD, OFFER_BIG, OFFER_BIG_SIZE, OFFER_SUB, SUFFIX = "2 rings $119.99  ·  $60 each", "2 for $119.99.", 92, "No monthly fee.", "-2x"
else:
    OFFER_CARD, OFFER_BIG, OFFER_BIG_SIZE, OFFER_SUB, SUFFIX = "$79.99  ·  No monthly fee", "$79.99.", 110, "Paid once.", ""

def run(c): subprocess.run(c, check=True)
def path(src): return src if os.path.isabs(src) else next(p for p in (os.path.join(C, src), os.path.join(C1, src), os.path.join(F, src)) if os.path.exists(p))
def tf(texts): return ("," + ",".join(text_filter(*t) for t in texts)) if texts else ""

def render(name, i, s, price):
    kind, src, ss, dur, texts, flt, _ = s
    out = os.path.join(TMP, f"{name}_{i}.mp4"); enc = ["-map", "[v]", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-t", f"{dur}", out]
    if kind == "v":
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss}", "-t", f"{dur + 0.05}", "-i", path(src), "-i", GRAD, "-filter_complex",
             f"[0:v]{flt},fps=30,tpad=stop_mode=clone:stop_duration=2,eq=saturation=1.02:contrast=1.03[b];[b][1:v]overlay=0:0{tf(texts)},format=yuv420p[v]"] + enc)
    elif kind == "p":
        run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-t", f"{dur + 0.1}", "-i", path(src), "-i", GRAD, "-filter_complex",
             f"[0:v]scale=-1:2304:flags=lanczos,crop=1296:2304,zoompan=z='1+0.0012*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30[b];"
             f"[b][1:v]overlay=0:0{tf(texts)},format=yuv420p[v]"] + enc)
    else:
        run(["ffmpeg", "-y", "-v", "error", "-ss", "4.9", "-i", os.path.join(C, "r7_hero.mp4"), "-i", GRAD, "-filter_complex",
             f"[0:v]{FULL},tpad=stop_mode=clone:stop_duration={dur},eq=brightness=-0.10,zoompan=z='1+0.0006*on':d=1:s=1080x1920:fps=30[b];"
             f"[b][1:v]overlay=0:0{tf(card_texts(price))},format=yuv420p[v]"] + enc)
    return out

VIDEOS = {
 # ---------- Grupo A ----------
 "A2-24-horas": (M1, True, [
   V("r1_hook.mp4", 0.6, 2.4, [T("24 hours with", 250, 0.1, 2.4, size=86), T("a smart ring", 355, 0.4, 2.4, size=86)]),
   V("r6_phone.mp4", 0.0, 3.2, [T("7:00 AM", 1360, 0.05, 3.2, "pill"), T("Wake up.", 1460, 0.2, 3.2, size=82), T("See how you slept.", 1565, 0.7, 3.2, size=72)]),
   V("r2_coffee.mp4", 0.2, 3.0, [T("9:00 AM", 230, 0.05, 3.0, "pill"), T("No screen.", 330, 0.2, 3.0, size=82), T("No buzzing.", 430, 0.6, 3.0, size=82)]),
   V("clip1_run.mp4", 0.5, 3.0, [T("6:00 PM", 230, 0.05, 3.0, "pill"), T("Steps & activity,", 330, 0.2, 3.0, size=76), T("tracked for you.", 430, 0.5, 3.0, size=76)]),
   V("r4_sleep.mp4", 0.3, 3.2, [T("11:00 PM", 230, 0.05, 3.2, "pill"), T("Light enough", 330, 0.2, 3.2, size=82), T("to sleep in.", 430, 0.5, 3.2, size=82)]),
   K(3.8)]),
 "A3-sin-suscripcion": (M1, True, [
   V("r7_hero.mp4", 0.0, 3.0, [T("Premium smart rings:", 250, 0.1, 3.0, size=70), T("$299 or more.", 350, 0.6, 3.0, size=90)]),
   V("r3_sensor.mp4", 0.3, 2.8, [T("Some even charge", 250, 0.1, 2.8, size=74), T("a monthly fee.", 350, 0.4, 2.8, size=74)]),
   V("r6_phone.mp4", 0.0, 4.2, [T("This one:", 1340, 0.1, 4.2, size=74), T("free app,", 1440, 0.4, 4.2, size=90), T("no subscription.", 1550, 0.8, 4.2, size=90)], vo=[("app", 0.2)]),
   V("clip2_macro.mp4", 0.4, 3.0, [T(OFFER_BIG, 250, 0.1, 3.0, size=OFFER_BIG_SIZE), T(OFFER_SUB, 390, 0.5, 3.0, size=82)]),
   K(3.6, price=True)]),
 "A4-colores-tallas": (M1, True, [
   V("clip_colors.mp4", 0.0, 3.0, [T("Pick your color", 250, 0.1, 3.0, size=84)]),
   P("color-black.jpg", 1.6, [T("BLACK", 1560, 0.05, 1.6, "pill", size=56)]),
   P("color-silver.jpg", 1.6, [T("SILVER", 1560, 0.05, 1.6, "pill", size=56)]),
   P("color-gold.jpg", 1.6, [T("GOLD", 1560, 0.05, 1.6, "pill", size=56)]),
   V("ad_unboxing.mp4", 7.2, 3.4, [T("US sizes 6–13", 250, 0.1, 3.4, size=84), T("30-second size guide on our page", 1560, 0.8, 3.4, "small", size=42)], flt=UNBOX),
   K(3.6, price=True)]),
 # ---------- Grupo B ----------
 "B1-pov-10s": (M2, False, [
   V("r4_sleep.mp4", 0.3, 2.6, [T("POV: your ring", 250, 0.05, 2.6, size=84), T("knows how you slept", 355, 0.3, 2.6, size=74)]),
   V("r6_phone.mp4", 0.6, 2.0, [T("SLEEP · HEART RATE · STEPS", 1500, 0.05, 2.0, "pill", size=46)]),
   V("clip2_macro.mp4", 0.6, 2.0, [T("No screen.", 250, 0.05, 2.0, size=86), T("No subscription.", 355, 0.3, 2.0, size=86)]),
   K(3.4, price=True)]),
 "B2-3-razones": (M2, False, [
   V("r1_hook.mp4", 0.6, 2.4, [T("3 reasons to wear", 250, 0.05, 2.4, size=80), T("a ring, not a watch", 355, 0.3, 2.4, size=80)]),
   V("clip2_macro.mp4", 0.3, 2.8, [T("1", 230, 0.05, 2.8, "pill_accent", size=60), T("No screen.", 340, 0.15, 2.8, size=86), T("No buzzing.", 445, 0.4, 2.8, size=86)]),
   V("r4_sleep.mp4", 0.3, 2.8, [T("2", 230, 0.05, 2.8, "pill_accent", size=60), T("Light enough", 340, 0.15, 2.8, size=86), T("to sleep in", 445, 0.4, 2.8, size=86)]),
   V("r7_hero.mp4", 0.3, 2.8, [T("3", 230, 0.05, 2.8, "pill_accent", size=60), T("More than a week", 340, 0.15, 2.8, size=80), T("per charge", 445, 0.4, 2.8, size=80)]),
   V("r6_phone.mp4", 0.0, 2.8, [T("BONUS", 1340, 0.05, 2.8, "pill_accent", size=50), T("Free app.", 1450, 0.15, 2.8, size=86), T("No monthly fee.", 1555, 0.4, 2.8, size=86)]),
   K(3.4, price=True)]),
 # B2 con otro gancho: mismo cuerpo y cierre que B2 (el ganador), solo cambian los primeros 2.4 s
 "B2b-precio": (M2, False, [
   V("clip4_product.mp4", 0.2, 2.4, [T("Why pay $299+", 250, 0.05, 2.4, size=90), T("for a smart ring?", 355, 0.3, 2.4, size=80)]),
   V("clip2_macro.mp4", 0.3, 2.8, [T("1", 230, 0.05, 2.8, "pill_accent", size=60), T("No screen.", 340, 0.15, 2.8, size=86), T("No buzzing.", 445, 0.4, 2.8, size=86)]),
   V("r4_sleep.mp4", 0.3, 2.8, [T("2", 230, 0.05, 2.8, "pill_accent", size=60), T("Light enough", 340, 0.15, 2.8, size=86), T("to sleep in", 445, 0.4, 2.8, size=86)]),
   V("r7_hero.mp4", 0.3, 2.8, [T("3", 230, 0.05, 2.8, "pill_accent", size=60), T("More than a week", 340, 0.15, 2.8, size=80), T("per charge", 445, 0.4, 2.8, size=80)]),
   V("r6_phone.mp4", 0.0, 2.8, [T("BONUS", 1340, 0.05, 2.8, "pill_accent", size=50), T("Free app.", 1450, 0.15, 2.8, size=86), T("No monthly fee.", 1555, 0.4, 2.8, size=86)]),
   K(3.4, price=True)]),
 "B2c-reloj": (M2, False, [
   V("clip3_night.mp4", 0.2, 2.4, [T("Still sleeping", 250, 0.05, 2.4, size=86), T("in a smartwatch?", 355, 0.3, 2.4, size=86)]),
   V("clip2_macro.mp4", 0.3, 2.8, [T("1", 230, 0.05, 2.8, "pill_accent", size=60), T("No screen.", 340, 0.15, 2.8, size=86), T("No buzzing.", 445, 0.4, 2.8, size=86)]),
   V("r4_sleep.mp4", 0.3, 2.8, [T("2", 230, 0.05, 2.8, "pill_accent", size=60), T("Light enough", 340, 0.15, 2.8, size=86), T("to sleep in", 445, 0.4, 2.8, size=86)]),
   V("r7_hero.mp4", 0.3, 2.8, [T("3", 230, 0.05, 2.8, "pill_accent", size=60), T("More than a week", 340, 0.15, 2.8, size=80), T("per charge", 445, 0.4, 2.8, size=80)]),
   V("r6_phone.mp4", 0.0, 2.8, [T("BONUS", 1340, 0.05, 2.8, "pill_accent", size=50), T("Free app.", 1450, 0.15, 2.8, size=86), T("No monthly fee.", 1555, 0.4, 2.8, size=86)]),
   K(3.4, price=True)]),
 "B3-en-la-mano": (M2, True, [
   V("ad_unboxing.mp4", 6.9, 3.6, [T("Slips on", 250, 0.1, 3.6, size=90), T("in seconds", 355, 0.4, 3.6, size=90)], flt=UNBOX),
   V("ad_unboxing.mp4", 10.4, 3.4, [T("Feels like", 250, 0.1, 3.4, size=90), T("a normal ring", 355, 0.4, 3.4, size=90)], flt=UNBOX),
   V("clip_home.mp4", 0.3, 3.2, [T("Wear it 24/7", 250, 0.1, 3.2, size=90), T("Water-resistant (IP68)", 1560, 0.6, 3.2, "small", size=44)]),
   V("clip1_run.mp4", 0.8, 2.6, [T("Tracks steps,", 250, 0.1, 2.6, size=84), T("activity & heart rate", 355, 0.3, 2.6, size=76)]),
   K(3.6, price=True)]),
 "B4-que-mide": (M1, True, [
   P("1-ring-case-hero.jpg", 2.6, [T("Your health.", 250, 0.1, 2.6, size=88), T("At your fingertips.", 355, 0.6, 2.6, size=88)], vo=[("hook", 0.2)]),
   P("3-ring-sleep.jpg", 1.7, [T("SLEEP", 250, 0.05, 1.7, "pill", size=56)], vo=[("sleep", 0.2)]),
   P("5-ring-sensors.jpg", 1.5, [T("HEART RATE", 250, 0.05, 1.5, "pill", size=56)], vo=[("heart", 0.15)]),
   P("2-ring-coffee-hand.jpg", 3.2, [T("STEPS & ACTIVITY", 250, 0.05, 3.2, "pill", size=56), T("Day and night", 1560, 1.4, 3.2, "small", size=50)], vo=[("steps", 0.1)]),
   P("4-ring-app.jpg", 4.4, [T("Free app", 1420, 0.1, 4.4, size=92), T("No monthly subscription", 1560, 1.6, 4.4, "small", size=50)], vo=[("app", 0.2)]),
   K(3.8, price=True)]),
}

def build(name):
    music, _, segs = VIDEOS[name]
    price = OFFER == "2x" or not name.startswith("A2")   # A2 cierra solo con la marca (salvo con la oferta 2x)
    parts, vo, t0 = [], [], 0.0
    for i, s in enumerate(segs):
        parts.append(render(name, i, s, price)); vo += [(p, t0 + at) for p, at in s[6]]; t0 += s[3]
    total, n = t0, len(parts)
    ins = sum([["-i", p] for p in parts], []) + ["-i", music] + (["-i", VO] if vo else [])
    fc = ["".join(f"[{i}:v]" for i in range(n)) + f"concat=n={n}:v=1:a=0[v]",
          f"[{n}:a]atrim=0:{total},asetpts=PTS-STARTPTS,volume=0.8,afade=t=in:d=0.3,afade=t=out:st={total - 1.2:.2f}:d=1.2[mus]"]
    if vo:
        fc.append(f"[{n + 1}:a]asplit={len(vo)}" + "".join(f"[s{j}]" for j in range(len(vo))))
        for j, (p, t) in enumerate(vo):
            a, b = PH[p]
            fc.append(f"[s{j}]atrim={max(a - 0.05, 0):.2f}:{b + 0.1:.2f},asetpts=PTS-STARTPTS,afade=t=out:st={b - a + 0.05:.2f}:d=0.08,"
                      f"adelay={int(t * 1000)}|{int(t * 1000)},volume=1.5[p{j}]")
        fc.append("".join(f"[p{j}]" for j in range(len(vo))) + f"amix=inputs={len(vo)}:normalize=0,apad,atrim=0:{total},"
                  "highpass=f=70,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[voz]")
        fc += ["[voz]asplit[voz1][vsc]", "[mus][vsc]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=400[md]",
               "[md][voz1]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]"]
    else:
        fc.append("[mus]loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]")
    out = os.path.join(OUT, f"kaviro-anillo-{name}{SUFFIX}.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-maxrate", "9M", "-bufsize", "18M", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", f"{total}", out])
    run(["exiftool", "-overwrite_original", "-q", AI, out]); print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    for n in (sys.argv[1:] or VIDEOS): build(n)
