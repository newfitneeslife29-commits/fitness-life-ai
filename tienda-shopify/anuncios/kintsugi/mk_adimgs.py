#!/usr/bin/env python3
"""3 imagenes de anuncio 1080x1350 para el kintsugi: antes/despues, oferta, regalo."""
from PIL import Image, ImageDraw, ImageFont
import os
D = os.path.dirname(os.path.abspath(__file__)); G = os.path.join(D, "gen")
SI = "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"
SB = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
IB = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
IX = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
IS = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
if not os.path.exists(IS): IS = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
W, H = 1080, 1350
GOLD = (231, 200, 115); DARK = (26, 18, 8); CREAM = (250, 244, 232)
f = lambda p, s: ImageFont.truetype(p, s)

def cover(path, w, h, focus=0.5):
    im = Image.open(path).convert("RGB"); iw, ih = im.size; s = max(w/iw, h/ih)
    im = im.resize((int(iw*s), int(ih*s)), Image.LANCZOS); iw, ih = im.size
    top = int((ih-h)*focus)
    return im.crop(((iw-w)//2, top, (iw-w)//2+w, top+h))

def grad(img, top, strength, span):
    ov = Image.new("RGBA", img.size, (0,0,0,0)); d = ImageDraw.Draw(ov); w, h = img.size
    for y in range(int(h*span)):
        a = int(strength*(1-y/(h*span))**1.3); yy = y if top else h-1-y
        d.line([(0,yy),(w,yy)], fill=(0,0,0,a))
    return Image.alpha_composite(img.convert("RGBA"), ov)

def pill(d, cx, cy, t, font, fg, bg, padx=30, pady=16, r=34):
    b = d.textbbox((0,0), t, font=font); tw, th = b[2]-b[0], b[3]-b[1]
    d.rounded_rectangle([cx-tw//2-padx, cy-th//2-pady, cx+tw//2+padx, cy+th//2+pady], radius=r, fill=bg)
    d.text((cx, cy), t, font=font, fill=fg, anchor="mm")

def shadow_text(d, xy, t, font, fill=(255,255,255), anchor="mm"):
    x, y = xy
    d.text((x+2, y+3), t, font=font, fill=(0,0,0,150), anchor=anchor)
    d.text((x, y), t, font=font, fill=fill, anchor=anchor)

# 1) ANTES / DESPUES
top = cover(os.path.join(G, "k0_broken.png"), W, H//2, 0.62)
bot = cover(os.path.join(G, "k4_done.png"), W, H//2, 0.55)
base = Image.new("RGBA", (W, H)); base.paste(top, (0,0)); base.paste(bot, (0, H//2))
base = grad(base, True, 150, 0.22)
d = ImageDraw.Draw(base, "RGBA")
d.rectangle([0, H//2-4, W, H//2+4], fill=GOLD+(255,))
pill(d, 130, 90 + 140, "BEFORE", f(IX, 34), "white", (26,18,8,215))
pill(d, 130, H//2 + 70, "AFTER", f(IX, 34), DARK, GOLD+(245,))
shadow_text(d, (W//2, 70), "Turn broken into beautiful", f(SI, 66))
pill(d, W//2, H-80, "Gold Kintsugi Repair Kit  ·  Shop now", f(IB, 36), DARK, GOLD+(245,))
base.convert("RGB").save(os.path.join(D, "ad_before_after.jpg"), quality=92)

# 2) OFERTA / LO QUE TRAE
base = cover(os.path.join(G, "k1_kit.png"), W, H, 0.6).convert("RGBA")
base = grad(base, True, 170, 0.30); base = grad(base, False, 215, 0.40)
d = ImageDraw.Draw(base, "RGBA")
shadow_text(d, (W//2, 80), "Everything you need", f(SI, 64))
shadow_text(d, (W//2, 160), "to repair with gold", f(SI, 64))
pill(d, W//2, 250, "Adhesive  ·  Gold powder  ·  Tools  ·  Gloves", f(IS, 32), "white", (26,18,8,200))
shadow_text(d, (W//2, H-330), "Gold Kintsugi Repair Kit", f(SB, 62))
pill(d, W//2, H-225, "1 kit $50.83   ·   2 kits $84", f(IX, 50), DARK, GOLD+(248,), padx=36, pady=20)
pill(d, W//2, H-120, "Buy 2, save $17  ·  Free shipping", f(IB, 36), "white", (26,18,8,225))
base.convert("RGB").save(os.path.join(D, "ad_offer.jpg"), quality=92)

# 3) REGALO
base = cover(os.path.join(G, "k4_done.png"), W, H, 0.5).convert("RGBA")
base = grad(base, True, 175, 0.32); base = grad(base, False, 200, 0.36)
d = ImageDraw.Draw(base, "RGBA")
shadow_text(d, (W//2, 90), "A gift with a story", f(SI, 74))
shadow_text(d, (W//2, 175), "for the ones who keep what matters", f(SI, 44))
pill(d, W//2, H-210, "The Japanese art of repairing with gold", f(IS, 36), "white", (26,18,8,215))
pill(d, W//2, H-105, "Gold Kintsugi Repair Kit  ·  Shop now", f(IX, 38), DARK, GOLD+(248,))
base.convert("RGB").save(os.path.join(D, "ad_gift.jpg"), quality=92)
print("ok")
