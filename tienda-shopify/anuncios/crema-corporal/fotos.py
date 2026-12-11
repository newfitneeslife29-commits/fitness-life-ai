#!/usr/bin/env python3
"""Fotos de la página de la crema corporal (1080x1350), diseñadas desde el frasco recortado."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os
D = os.path.dirname(os.path.abspath(__file__))
FD = "/usr/share/fonts/opentype/inter/"
XB, BD = FD + "Inter-ExtraBold.otf", FD + "InterDisplay-Bold.otf"
SB = FD + "Inter-SemiBold.otf" if os.path.exists(FD + "Inter-SemiBold.otf") else FD + "Inter-Medium.otf"
W, H = 1080, 1350
PLUM, DARK, CREAM, WHITE, GOLD = (142, 43, 94), (40, 22, 34), (251, 243, 238), (255, 255, 255), (255, 206, 84)
F = lambda p, s: ImageFont.truetype(p, s)
JAR = Image.open(os.path.join(D, "jar.png")).convert("RGBA")

def bg(top=(250, 236, 230), bot=(236, 205, 196)):
    im = Image.new("RGBA", (W, H)); d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H; d.line([(0, y), (W, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
    # luz suave
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(glow)
    g.ellipse([W * 0.1, H * 0.25, W * 0.9, H * 0.85], fill=(255, 255, 255, 120))
    return Image.alpha_composite(im, glow.filter(ImageFilter.GaussianBlur(120)))

def jar(h):
    w = int(JAR.width * h / JAR.height); return JAR.resize((w, h), Image.LANCZOS)

def place(im, j, cx, by, shadow=True):
    x, y = int(cx - j.width / 2), int(by - j.height)
    if shadow:
        sh = Image.new("RGBA", im.size, (0, 0, 0, 0)); s = ImageDraw.Draw(sh)
        s.ellipse([x + j.width * 0.08, by - 22, x + j.width * 0.92, by + 22], fill=(90, 40, 50, 110))
        im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(18)))
    im.alpha_composite(j, (x, y)); return im

def ctext(d, y, t, f, fill=DARK):
    d.text((W // 2, y), t, font=f, fill=fill, anchor="ma")

def pill(d, cx, cy, t, f, fg, bgc, padx=34, pady=18):
    b = d.textbbox((0, 0), t, font=f); tw, th = b[2] - b[0], b[3] - b[1]
    d.rounded_rectangle([cx - tw // 2 - padx, cy - th // 2 - pady, cx + tw // 2 + padx, cy + th // 2 + pady], radius=(th + 2 * pady) // 2, fill=bgc)
    d.text((cx, cy), t, font=f, fill=fg, anchor="mm")

def save(im, n):
    im.convert("RGB").save(os.path.join(D, n), quality=92); print(n)

# 1) Portada
im = bg(); d = ImageDraw.Draw(im)
ctext(d, 70, "Smooth, soft,", F(XB, 92)); ctext(d, 175, "firmer-looking skin", F(XB, 80), PLUM)
ctext(d, 285, "4-in-1 Body Firming Cream  ·  100 g", F(SB, 38), (110, 70, 85))
im = place(im, jar(720), W // 2, 1110); d = ImageDraw.Draw(im)
pill(d, W // 2, 1200, "Save $14.50 on 3 jars", F(XB, 50), DARK, GOLD, 44, 24)
ctext(d, 1270, "Free shipping  ·  30-day guarantee", F(SB, 34), (110, 70, 85))
save(im, "foto1-portada-5999.jpg")

# 2) Packs
im = bg((246, 232, 238), (226, 196, 212)); d = ImageDraw.Draw(im)
ctext(d, 70, "Save $14.50 on 3 jars", F(XB, 84), PLUM)
ctext(d, 190, "Stock up on your body-care routine", F(SB, 40), (110, 70, 85))
j = jar(500)
im = place(im, j, W // 2 - 270, 880); im = place(im, j, W // 2 + 270, 880); im = place(im, jar(560), W // 2, 920)
d = ImageDraw.Draw(im)
pill(d, W // 2, 1010, "3 Jars  $59.99  ·  Best value", F(XB, 50), DARK, GOLD, 44, 24)
pill(d, W // 2, 1110, "2 Jars  $39.83      1 Jar  $24.83", F(SB, 40), DARK, (255, 255, 255, 235))
ctext(d, 1200, "Free shipping on every order", F(BD, 44), PLUM)
save(im, "foto2-packs-5999.jpg")

# 3) Ingredientes
im = bg(); d = ImageDraw.Draw(im)
ctext(d, 70, "What's inside", F(XB, 92))
ctext(d, 180, "Rich, nourishing, never greasy", F(SB, 40), PLUM)
im = place(im, jar(560), 290, 1080); d = ImageDraw.Draw(im)
items = [("Ginger root oil", "warming massage feel"), ("Shea butter", "deep, lasting moisture"), ("Jojoba oil", "soft, smooth feel"),
         ("Honey extract", "nourishing care"), ("Hyaluronic acid", "all-day hydration")]
y = 330
for t, s in items:
    d.rounded_rectangle([560, y, 1030, y + 140], radius=28, fill=(255, 255, 255, 225))
    d.ellipse([588, y + 50, 628, y + 90], fill=PLUM)
    d.text((650, y + 34), t, font=F(BD, 40), fill=DARK); d.text((650, y + 84), s, font=F(SB, 30), fill=(120, 80, 95))
    y += 165
save(im, "foto3-ingredientes.jpg")

# 4) Cómo usar
im = bg((250, 240, 232), (232, 214, 200)); d = ImageDraw.Draw(im)
ctext(d, 70, "Your 2-minute ritual", F(XB, 86))
steps = [("1", "After your shower", "Apply on clean, dry skin"), ("2", "Massage in circles", "Belly, arms and thighs, 1–2 min"),
         ("3", "Morning & night", "Use daily for best results")]
y = 230
for n, t, s in steps:
    d.rounded_rectangle([80, y, 1000, y + 170], radius=34, fill=(255, 255, 255, 230))
    d.ellipse([115, y + 35, 215, y + 135], fill=PLUM); d.text((165, y + 85), n, font=F(XB, 56), fill=WHITE, anchor="mm")
    d.text((250, y + 40), t, font=F(BD, 46), fill=DARK); d.text((250, y + 100), s, font=F(SB, 34), fill=(120, 80, 95))
    y += 200
im = place(im, jar(470), W // 2, 1290)
save(im, "foto4-ritual.jpg")

# 5) Por qué
im = bg((244, 230, 236), (222, 196, 210)); d = ImageDraw.Draw(im)
ctext(d, 70, "Why you'll love it", F(XB, 90))
im = place(im, jar(620), W // 2, 900); d = ImageDraw.Draw(im)
for i, t in enumerate(["Absorbs fast, non-greasy", "For women & men", "Big 100 g jar", "Free shipping + 30-day guarantee"]):
    pill(d, W // 2, 990 + i * 88, ("✓  " if False else "") + t, F(BD, 40), DARK if i < 3 else WHITE, (255, 255, 255, 235) if i < 3 else PLUM + (255,))
save(im, "foto5-beneficios.jpg")
