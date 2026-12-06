#!/usr/bin/env python3
"""6 anuncios foto 1080x1350 del retinol con la oferta de diciembre."""
from PIL import Image, ImageDraw, ImageFont
import os
D = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(D, "..", "retinol-v2")
FD = "/usr/share/fonts/opentype/inter/"
XB, BD = FD + "Inter-ExtraBold.otf", FD + "InterDisplay-Bold.otf"
SB = FD + "Inter-SemiBold.otf" if os.path.exists(FD + "Inter-SemiBold.otf") else FD + "Inter-Medium.otf"
W, H = 1080, 1350
NAVY, ACCENT, YEL, WHITE = (11, 18, 32), (255, 79, 46), (255, 212, 59), (255, 255, 255)
F = lambda p, s: ImageFont.truetype(p, s)

def base(name, focus):
    im = Image.open(os.path.join(SRC, name + ".png")).convert("RGB")
    ch = int(768 * 5 / 4); top = int((1376 - ch) * focus)
    return im.crop((0, top, 768, top + ch)).resize((W, H), Image.LANCZOS).convert("RGBA")

def grad(im, top, strength, span):
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    n = int(H * span)
    for y in range(n):
        a = int(strength * (1 - y / n) ** 1.3); yy = y if top else H - 1 - y
        d.line([(0, yy), (W, yy)], fill=(0, 0, 0, a))
    return Image.alpha_composite(im, ov)

def text(d, y, t, f, fill=WHITE):
    d.text((W // 2 + 2, y + 3), t, font=f, fill=(0, 0, 0, 140), anchor="ma")
    d.text((W // 2, y), t, font=f, fill=fill, anchor="ma")

def pill(d, cy, t, f, fg, bg, padx=32, pady=18):
    b = d.textbbox((0, 0), t, font=f); tw, th = b[2] - b[0], b[3] - b[1]
    d.rounded_rectangle([W // 2 - tw // 2 - padx, cy - th // 2 - pady, W // 2 + tw // 2 + padx, cy + th // 2 + pady],
                        radius=(th + 2 * pady) // 2, fill=bg)
    d.text((W // 2, cy), t, font=f, fill=fg, anchor="mm")

def offer_block(d, y):
    """Bloque de precios inferior (y = centro del primer renglón)."""
    pill(d, y, "1 jar $24.99   ·   2 jars $49.99", F(SB, 38), NAVY, (255, 255, 255, 235))
    pill(d, y + 92, "90-day treatment: 3 jars $59.98", F(XB, 46), NAVY, YEL + (250,), padx=36, pady=22)
    pill(d, y + 182, "Free shipping  ·  30-day guarantee", F(XB, 36), WHITE, ACCENT + (245,))

def save(im, name):
    im.convert("RGB").save(os.path.join(D, name), quality=92); print(name)

# 1) Producto: la rutina de 90 días
im = grad(base("i4", 0.35), True, 200, 0.55); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "Your 90-day", F(XB, 104)); text(d, 190, "skin routine", F(XB, 104))
text(d, 315, "Retinol · Collagen · Hyaluronic Acid", F(SB, 42))
offer_block(d, 440); save(im, "foto1-rutina-90.jpg")

# 2) Espejo
im = grad(base("i0", 0.2), True, 170, 0.30); im = grad(im, False, 230, 0.45); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "My skin looked so tired...", F(BD, 66)); text(d, 160, "until I found this", F(BD, 66))
offer_block(d, 1110); save(im, "foto2-espejo.jpg")

# 3) Textura
im = grad(base("i1", 0.5), True, 200, 0.36); im = grad(im, False, 210, 0.42); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "Rich, silky,", F(XB, 96)); text(d, 180, "never greasy", F(XB, 96))
pill(d, 345, "Retinol · Collagen · Hyaluronic Acid", F(SB, 36), WHITE, NAVY + (215,))
offer_block(d, 1110); save(im, "foto3-textura.jpg")

# 4) Noche
im = grad(base("i2", 0.3), True, 150, 0.30); im = grad(im, False, 230, 0.45); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "Morning & night", F(XB, 92))
text(d, 185, "1 jar ≈ 1 month  ·  3 jars = 90 days", F(SB, 44))
offer_block(d, 1110); save(im, "foto4-noche.jpg")

# 5) Selfie
im = grad(base("i3", 0.25), True, 170, 0.30); im = grad(im, False, 230, 0.45); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "My new favorite", F(XB, 90)); text(d, 175, "face cream", F(XB, 90))
offer_block(d, 1110); save(im, "foto5-selfie.jpg")

# 6) Unboxing
im = grad(base("i5", 0.3), True, 170, 0.30); im = grad(im, False, 230, 0.45); d = ImageDraw.Draw(im, "RGBA")
text(d, 70, "Delivered to your door", F(XB, 80)); text(d, 170, "with free shipping", F(XB, 80))
offer_block(d, 1110); save(im, "foto6-unboxing.jpg")
