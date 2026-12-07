#!/usr/bin/env python3
"""Re-edita anuncios viejos con los precios actuales de la tienda:
tapa la tarjeta de precios vieja con una nueva y cambia la voz por una regrabada.
Uso: python3 reprecio.py [clave ...]"""
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

D = os.path.dirname(os.path.abspath(__file__)); A = os.path.dirname(D)
TMP = os.path.join(D, "tmp"); os.makedirs(TMP, exist_ok=True)
FD = "/usr/share/fonts/opentype/inter/"
BLACK, XB, SEMI = FD + "Inter-Black.otf", FD + "Inter-ExtraBold.otf", FD + "Inter-SemiBold.otf"
W, H = 1080, 1920
DARK, YEL, ACC = (11, 18, 32), (255, 212, 59), (255, 79, 46)
MUSIC = os.path.join(A, "retinol-v2", "music.mp3")

ADS = {
    "acupresion": dict(src="kaviro-acupressure-FINAL.mp4", voz="voz-acupresion.mp3",
                       title="FREE SHIPPING ON EVERY ORDER", hl=("1 set", "Mat · pillow · carry bag", "$39.83"), rows=[], start=17.0),
    "labiales": dict(src="kaviro-lip-FINAL.mp4", voz="voz-labiales.mp3",
                     title="FREE SHIPPING ON EVERY ORDER", hl=("Set of 3 shades", "Tinted lip balms", "$18.99"), rows=[], start=16.2),
    "pdrn": dict(src="kaviro-pdrn-FINAL.mp4", voz="voz-pdrn.mp3",
                 title="FREE SHIPPING ON EVERY ORDER", hl=("3 Jars", "Best value · $19.94 per jar", "$59.83"),
                 rows=[("2 Jars", "$49.83"), ("1 Jar", "$32.83")], start=13.0),
    "serum": dict(src="kaviro-serum-v2-FINAL.mp4", voz="voz-serum.mp3",
                  title="FREE SHIPPING ON EVERY ORDER", hl=("1 bottle", "Niacinamide serum · 40 ml", "$22.99"), rows=[], start=17.0),
    "retinol": dict(src="retinol-dic/kaviro-retinol-A-90day.mp4", voz="voz-retinol.mp3",
                    title="FREE SHIPPING ON EVERY ORDER", hl=("1 jar", "Retinol + Collagen + Hyaluronic", "$24.99"), rows=[], start=20.6),
}

def run(c): subprocess.run(c, check=True)
def probe(f): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).decode())
def font(p, s): return ImageFont.truetype(p, s)

def card_png(title, hl, rows, path):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x0, x1, y0 = 60, W - 60, 150
    h = 150 + 170 + len(rows) * 92 + 130
    h = max(h, 560)
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 14, x1, y0 + h + 14), 44, fill=(0, 0, 0, 120))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(18))); d = ImageDraw.Draw(im)
    d.rounded_rectangle((x0, y0, x1, y0 + h), 44, fill=(255, 255, 255, 255))
    fT = font(BLACK, 40); d.rounded_rectangle(((W - d.textlength(title, font=fT)) / 2 - 26, y0 + 34, (W + d.textlength(title, font=fT)) / 2 + 26, y0 + 104), 35, fill=DARK)
    d.text(((W - d.textlength(title, font=fT)) / 2, y0 + 45), title, font=fT, fill="white")
    ry = y0 + 150
    d.rounded_rectangle((x0 + 36, ry, x1 - 36, ry + 150), 30, fill=YEL)
    fP, fS = font(BLACK, 62), font(SEMI, 34)
    d.text((x0 + 72, ry + 20), hl[0], font=fP, fill=DARK)
    d.text((x0 + 72, ry + 94), hl[1], font=fS, fill=DARK)
    d.text((x1 - 72 - d.textlength(hl[2], font=fP), ry + 38), hl[2], font=fP, fill=DARK)
    fR = font(XB, 52)
    for i, (a, b) in enumerate(rows):
        yy = ry + 180 + i * 92
        d.text((x0 + 72, yy), a, font=fR, fill=DARK); d.text((x1 - 72 - d.textlength(b, font=fR), yy), b, font=fR, fill=DARK)
        if i < len(rows) - 1: d.line((x0 + 60, yy + 80, x1 - 60, yy + 80), fill=(228, 228, 232), width=3)
    fy = y0 + h - 116
    d.rounded_rectangle((x0 + 36, fy, x1 - 36, fy + 90), 45, fill=ACC)
    t = "SHOP NOW  ·  kavirostore.store"; fF = font(BLACK, 42)
    d.text(((W - d.textlength(t, font=fF)) / 2, fy + 20), t, font=fF, fill="white")
    im.save(path)

def last_cut(src):
    """inicio de la última escena (tarjeta de precios): último corte detectado en los últimos 9 s"""
    dur = probe(src); st = max(0, dur - 9)
    out = subprocess.run(["ffmpeg", "-ss", f"{st}", "-i", src, "-vf", "select='gt(scene,0.08)',showinfo", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    ts = [float(l.split("pts_time:")[1].split()[0]) + st for l in out.splitlines() if "pts_time:" in l]
    return (ts[-1] if ts else dur - 5.0), dur

def build(k):
    a = ADS[k]; src = os.path.join(A, a["src"]); voz = os.path.join(D, a["voz"])
    # inicio de la escena final = suma de escenas previas - fundidos (de los scripts originales)
    cut, dur = a["start"], probe(src)
    t0 = max(cut - 0.02, 0)  # justo al empezar la escena final, antes que el texto viejo
    vlen = probe(voz) + 0.4
    total = max(dur, vlen + 1.2)
    png = os.path.join(TMP, f"card_{k}.png"); card_png(a["title"], a["hl"], a["rows"], png)
    out = os.path.join(D, f"kaviro-{k}-precio-actual.mp4")
    fc = (f"[0:v]tpad=stop_mode=clone:stop_duration={total - dur + 0.1:.2f}[b];"
          f"[1:v]format=rgba,fade=t=in:st={t0:.2f}:d=0.15:alpha=1[c];"
          f"[b][c]overlay=0:0:enable='gte(t,{t0:.2f})'[v];"
          f"[2:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,volume=0.14,afade=t=in:d=0.5,afade=t=out:st={total - 1.2:.2f}:d=1.2[m];"
          f"[3:a]adelay=400|400,volume=1.6,highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[vo];"
          f"[m][vo]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]")
    run(["ffmpeg", "-y", "-v", "error", "-i", src, "-loop", "1", "-t", f"{total:.2f}", "-i", png,
         "-stream_loop", "-1", "-i", MUSIC, "-i", voz, "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
         "-t", f"{total:.2f}", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
    run(["exiftool", "-overwrite_original", "-q",
         "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia", out])
    print("ok", k, f"corte {cut:.2f}s, total {total:.1f}s (voz {vlen:.1f}s)")

if __name__ == "__main__":
    for k in (sys.argv[1:] or list(ADS)): build(k)
