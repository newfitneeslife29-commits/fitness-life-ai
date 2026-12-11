#!/usr/bin/env python3
"""4-in-1 Body Cream: 2 anuncios (emocional E / demo D) x 3 hooks = 6 videos 9:16.
Captions sincronizadas con la voz (tramos detectados por silencios), hook arriba,
barra de progreso, cierre con tarjeta de oferta. Uso: python3 montaje.py [E1 D2 ...]"""
import os, subprocess, sys, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
FD = "/usr/share/fonts/opentype/inter/"
BLACK, XB, BOLD, SEMI = FD+"Inter-Black.otf", FD+"Inter-ExtraBold.otf", FD+"Inter-Bold.otf", FD+"Inter-SemiBold.otf"
W, H, FPS = 1080, 1920, 30
PINK, PLUM, DARK, YEL = (214, 38, 120), (142, 43, 94), (28, 16, 24), (255, 212, 59)
MUSIC = os.path.join(D, "..", "..", "retinol-v2", "music.mp3")
TEMPO = 1.12
NEW = os.environ.get("NEWPRICE") == "1"  # oferta dic-11: 3 jars $59.99 (save $14.50)
# altura del caption por escena: lejos de caras y de donde se aplica la crema
CAP_Y = {"v0": 1430, "v1": 1150, "v2": 130, "v3": 130, "v3b": 130, "v5": 1480, "v6": 130, "v6b": 130, "v4": 1500, "v8c": 1500}

def run(c): subprocess.run(c, check=True)
def probe(f): return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f]).decode())

# ---------- voz: detectar tramos de habla, recortar pausas ----------
def speech_segments(f, noise="-38dB", d=0.22):
    out = subprocess.run(["ffmpeg","-i",f,"-af",f"silencedetect=noise={noise}:d={d}","-f","null","-"],
                         capture_output=True, text=True).stderr
    st, en = [], []
    for l in out.splitlines():
        if "silence_start" in l: st.append(float(l.split("silence_start:")[1]))
        if "silence_end" in l: en.append(float(l.split("silence_end:")[1].split("|")[0]))
    total = probe(f); segs = []; cur = 0.0
    for s, e in zip(st, en + [total]):
        if s - cur > 0.12: segs.append((cur, s))
        cur = e
    if total - cur > 0.12: segs.append((cur, total))
    return segs

def tight_voice(src, groups, out):
    """groups: lista de listas de índices de tramos (una por frase). Devuelve tiempos (ini, fin) por frase en la voz final."""
    segs = speech_segments(src)
    parts, times, t = [], [], 0.0
    for gi, g in enumerate(groups):
        a, b = segs[g[0]][0] - 0.04, segs[g[-1]][1] + 0.06
        parts.append((a, b)); times.append((t, t + (b - a))); t += (b - a) + 0.16
    fc = []; labels = []
    for i, (a, b) in enumerate(parts):
        fc.append(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,apad=pad_dur=0.16[p{i}]"); labels.append(f"[p{i}]")
    fc.append("".join(labels) + f"concat=n={len(parts)}:v=0:a=1,atempo={TEMPO}[a]")
    run(["ffmpeg","-y","-v","error","-i",src,"-filter_complex",";".join(fc),"-map","[a]","-ar","44100",out])
    return [(a / TEMPO, b / TEMPO) for a, b in times], segs

# ---------- gráficos PIL ----------
def font(p, s): return ImageFont.truetype(p, s)

def caption_png(text, hi, path):
    """Caption estilo TikTok: palabras blancas con borde, palabra clave en caja rosa."""
    f = font(BLACK, 66); words = text.split(); his = set(hi.split()) if hi else set()
    im = Image.new("RGBA", (W, 420), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    lines, cur = [], []
    for w_ in words:
        test = " ".join(cur + [w_])
        if d.textlength(test, font=f) > 900 and cur: lines.append(cur); cur = [w_]
        else: cur.append(w_)
    lines.append(cur)
    y = 20
    for ln in lines:
        widths = [d.textlength(w_, font=f) for w_ in ln]; sp = 20
        x = (W - (sum(widths) + sp * (len(ln) - 1))) / 2
        for w_, wd in zip(ln, widths):
            if w_.strip(".,?!") in his:
                d.rounded_rectangle((x - 14, y - 6, x + wd + 14, y + 84), 18, fill=PINK + (255,))
                d.text((x, y), w_, font=f, fill="white")
            else:
                d.text((x, y), w_, font=f, fill="white", stroke_width=7, stroke_fill=(0, 0, 0, 200))
            x += wd + sp
        y += 100
    im.save(path)

def hook_png(l1, l2, path):
    im = Image.new("RGBA", (W, 420), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    f1, f2 = font(BLACK, 70), font(XB, 54)
    w1 = d.textlength(l1, font=f1); w2 = d.textlength(l2, font=f2) if l2 else 0
    bw = max(w1, w2) + 90; bh = 120 + (80 if l2 else 0)
    x0 = (W - bw) / 2
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((x0, 34, x0 + bw, 34 + bh), 34, fill=(0, 0, 0, 110))
    im = Image.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)), im); d = ImageDraw.Draw(im)
    d.rounded_rectangle((x0, 20, x0 + bw, 20 + bh), 34, fill=(255, 255, 255, 245))
    d.text(((W - w1) / 2, 40), l1, font=f1, fill=DARK)
    if l2: d.text(((W - w2) / 2, 128), l2, font=f2, fill=PINK)
    im.save(path)

def offer_png(path):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    g = Image.new("L", (1, H)); [g.putpixel((0, y), int(max(0, (y - 760) / 1160) ** 1.3 * 215)) for y in range(H)]
    im.paste(Image.new("RGBA", (W, H), (20, 8, 16, 255)), (0, 0), g.resize((W, H)))
    d = ImageDraw.Draw(im)
    cx0, cx1, y0 = 70, W - 70, 920
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((cx0, y0 + 14, cx1, y0 + 640), 44, fill=(0, 0, 0, 120))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(18))); d = ImageDraw.Draw(im)
    d.rounded_rectangle((cx0, y0, cx1, y0 + 626), 44, fill=(255, 255, 255, 248))
    fT, fP, fS, fB = font(BLACK, 54), font(BLACK, 60), font(SEMI, 34), font(XB, 30)
    t = "SAVE $14.50 ON 3 JARS" if NEW else "BUY 2, GET 1 FREE"; d.text(((W - d.textlength(t, font=fT)) / 2, y0 + 40), t, font=fT, fill=PINK)
    # fila destacada
    ry = y0 + 130
    d.rounded_rectangle((cx0 + 36, ry, cx1 - 36, ry + 150), 30, fill=YEL + (255,))
    d.text((cx0 + 70, ry + 22), "3 Jars", font=fP, fill=DARK)
    d.text((cx0 + 70, ry + 92), ("Best value  ·  $20 per jar" if NEW else "Best value  ·  $16.55 per jar"), font=fS, fill=DARK)
    p = "$59.99" if NEW else "$49.66"; d.text((cx1 - 70 - d.textlength(p, font=fP), ry + 40), p, font=fP, fill=DARK)
    bd = "MOST POPULAR"; bw = d.textlength(bd, font=fB) + 40
    d.rounded_rectangle((cx1 - 70 - bw, ry - 26, cx1 - 70, ry + 22), 24, fill=PINK + (255,))
    d.text((cx1 - 50 - bw, ry - 22), bd, font=fB, fill="white")
    for i, (a, b) in enumerate([("2 Jars", "$39.83"), ("1 Jar", "$24.83")]):
        yy = ry + 180 + i * 92
        d.text((cx0 + 70, yy), a, font=font(XB, 50), fill=DARK)
        d.text((cx1 - 70 - d.textlength(b, font=font(XB, 50)), yy), b, font=font(XB, 50), fill=DARK)
        if i == 0: d.line((cx0 + 60, yy + 78, cx1 - 60, yy + 78), fill=(230, 220, 226), width=3)
    fy = y0 + 500
    d.rounded_rectangle((cx0 + 36, fy, cx1 - 36, fy + 96), 48, fill=PINK + (255,))
    t = "FREE SHIPPING  ·  SHOP NOW"; ff = font(BLACK, 44)
    d.text(((W - d.textlength(t, font=ff)) / 2, fy + 22), t, font=ff, fill="white")
    im.save(path)

def bar_png(path):
    im = Image.new("RGBA", (W, 10), PINK + (255,)); im.save(path)

# ---------- definición de anuncios ----------
# frase: (índices de tramos de voz, caption, palabras resaltadas, escena)
ADS = {
    "E": dict(voice="vozE.mp3", phrases=[
        ([0, 1], "Long day... dry skin...", "dry", "v0"),
        ([2], "and zero time for me?", "me?", "v0"),
        ([3], "My 2-minute after-shower ritual", "2-minute", "v2"),
        ([4], "This 4-in-1 body cream melts right in", "4-in-1", "v5"),
        ([5, 6], "Waist, legs, arms", "Waist,", "v3"),
        ([7, 8, 9], "Smooth, soft, firmer-looking skin", "firmer-looking", "v6"),
        ([10, 11], "My little moment of confidence", "confidence", "v3b"),
        ([12, 13, 14, 15], "Buy 2, get 1 FREE + free shipping", "FREE", "END"),
    ], hooks=[("Dry winter skin?", "My 2-min body ritual"),
              ("POV: you stopped", "skipping body care"),
              ("The cream I use", "after every shower")]),
    "D": dict(voice="vozD.mp3", phrases=[
        ([0, 1], "Watch this texture", "texture", "v5"),
        ([2, 3], "Rich & whipped, never greasy", "never greasy", "v5"),
        ([4, 5, 6], "Ginger + Shea + Hyaluronic acid in one jar", "one jar", "v2"),
        ([7, 8], "Massage it in... it melts right in", "melts", "v6"),
        ([9], "Smooth, satin glow", "glow", "v6b"),  # sin toma de espejo (reflejo falso)
        ([10], "Waist, legs, arms, anywhere", "Waist,", "v8c"),
        ([11, 12, 13], "Buy 2, get 1 FREE + free shipping", "FREE", "END"),
    ], hooks=[("Watch this texture", "melt into the skin"),
              ("Ginger + Shea + Hyaluronic", "in one jar"),
              ("Silky, never greasy", "see for yourself")]),
}

def scene_src(key):
    m = {"v3b": ("v3.mp4", 2.4), "v6b": ("v6.mp4", 2.4)}  # segunda mitad del clip de cintura
    f, off = m.get(key, (key + ".mp4", 0.0))
    return os.path.join(D, f), off

def render_scene(key, dur, out):
    src, off = scene_src(key); L = probe(src) - off
    vf = []
    if dur > L - 0.05: vf.append(f"setpts=PTS*{(dur + 0.15) / L:.4f}")
    z = 1.06
    vf += [f"scale={int(W*z)}:{int(H*z)}:flags=lanczos:force_original_aspect_ratio=increase",
           f"crop={W}:{H}:(iw-{W})/2:(ih-{H})/2+(ih-{H})*(0.5-t/{2*dur:.2f})*0.6",
           "unsharp=5:5:0.6", "eq=contrast=1.04:saturation=1.07", f"fps={FPS}", "format=yuv420p"]
    run(["ffmpeg","-y","-v","error","-ss",f"{off}","-i",src,"-t",f"{dur:.3f}","-an","-vf",",".join(vf),
         "-c:v","libx264","-preset","medium","-crf","17","-r",str(FPS),out])

def build(ad, hook_i):
    A = ADS[ad]; name = f"{ad}{hook_i+1}"
    voice_src = os.path.join(D, A["voice"]); voice = os.path.join(TMP, f"voz_{ad}.wav")
    ph = A["phrases"]
    times, _ = tight_voice(voice_src, [p[0] for p in ph], voice)
    if NEW:  # la voz del cierre decía la oferta vieja: se corta antes de esa frase
        cut = times[-1][0]; tv = voice + ".cut.wav"
        run(["ffmpeg","-y","-v","error","-i",voice,"-t",f"{cut:.3f}","-af",f"afade=t=out:st={max(0,cut-0.15):.3f}:d=0.15",tv]); os.replace(tv, voice)
    VO = 0.35  # retardo de la voz
    vlen = probe(voice)
    # escenas: cambian cuando cambia la escena de la frase
    cuts = []
    for (idx, cap, hi, sc), (a, b) in zip(ph, times):
        if not cuts or cuts[-1][0] != sc: cuts.append([sc, a + VO])
    end_dur = max(4.6, vlen + VO + 1.4 - cuts[-1][1])
    total = cuts[-1][1] + end_dur
    cuts[0][1] = 0.0
    segs = []
    for i, (sc, st) in enumerate(cuts):
        en = cuts[i + 1][1] if i + 1 < len(cuts) else total
        key = "v4" if sc == "END" else sc
        out = os.path.join(TMP, f"{name}_s{i}.mp4"); render_scene(key, en - st, out); segs.append(out)
    # concat de escenas (corte seco, más dinámico)
    lst = os.path.join(TMP, f"{name}.txt")
    open(lst, "w").write("".join(f"file '{s}'\n" for s in segs))
    base = os.path.join(TMP, f"{name}_base.mp4")
    run(["ffmpeg","-y","-v","error","-f","concat","-safe","0","-i",lst,"-c","copy",base])
    # overlays
    ins = ["-i", base]; fc = []; prev = "[0:v]"; n = 1
    def add(png, x, y, a, b, fade=0.12):
        nonlocal prev, n
        ins.extend(["-loop","1","-t",f"{total:.2f}","-i",png])
        fc.append(f"[{n}:v]format=rgba,fade=t=in:st={a:.2f}:d={fade}:alpha=1,fade=t=out:st={max(a, b-0.1):.2f}:d=0.1:alpha=1[o{n}]")
        fc.append(f"{prev}[o{n}]overlay={x}:{y}:enable='between(t,{a:.2f},{b:.2f})'[v{n}]"); prev = f"[v{n}]"; n += 1
    end_t = cuts[-1][1]
    for i, ((idx, cap, hi, sc), (a, b)) in enumerate(zip(ph, times)):
        if sc == "END": continue
        nxt = times[i + 1][0] if i + 1 < len(times) else b
        p = os.path.join(TMP, f"cap_{ad}{i}.png"); caption_png(cap, hi, p)
        add(p, 0, CAP_Y.get(sc, 1150), a + VO, min(nxt + VO, end_t))
    hp = os.path.join(TMP, f"hook_{name}.png"); hook_png(*A["hooks"][hook_i], hp)
    add(hp, 0, 190, 0.0, min(3.0, end_t), fade=0.01)
    op = os.path.join(TMP, "offer.png"); offer_png(op); add(op, 0, 0, end_t + 0.15, total, fade=0.3)
    bp = os.path.join(TMP, "bar.png"); bar_png(bp)
    ins.extend(["-loop","1","-t",f"{total:.2f}","-i",bp])
    fc.append(f"{prev}[{n}:v]overlay=x='-{W}+{W}*t/{total:.2f}':y=0[vb]"); prev = "[vb]"; n += 1
    ins.extend(["-stream_loop","-1","-i",MUSIC,"-i",voice])
    fc.append(f"[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,volume=0.13,afade=t=in:d=0.3,afade=t=out:st={total-1.2:.2f}:d=1.2[m]")
    fc.append(f"[{n+1}:a]adelay={int(VO*1000)}|{int(VO*1000)},volume=1.5,highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[vo]")
    fc.append("[m][vo]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]")
    out = os.path.join(D, f"kaviro-crema-{name}{'-5999' if NEW else ''}.mp4")
    run(["ffmpeg","-y","-v","error"] + ins + ["-filter_complex",";".join(fc),"-map",prev,"-map","[a]","-t",f"{total:.2f}",
         "-c:v","libx264","-preset","medium","-crf","19","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",out])
    run(["exiftool","-overwrite_original","-q","-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia",out])
    print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    targets = sys.argv[1:] or [f"{a}{i}" for a in ADS for i in (1, 2, 3)]
    for t in targets: build(t[0], int(t[1]) - 1)
