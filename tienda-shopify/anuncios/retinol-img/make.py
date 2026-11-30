from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os
SRC = os.path.join(os.path.dirname(__file__), '..', 'retinol-v2')
OUT = os.path.dirname(__file__)
XB = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
BOLD = "/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf"
MED = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
W, H = 1080, 1350
ACCENT = (255, 92, 53)
NAVY = (22, 33, 92)

def base(name, top):
    im = Image.open(os.path.join(SRC, name + '.png')).convert('RGB')
    # crop 4:5 from 768x1376
    ch = int(768 * 5 / 4)
    im = im.crop((0, top, 768, top + ch)).resize((W, H), Image.LANCZOS)
    return im

def shade(im, y0, y1, alpha_max, top=True):
    ov = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(ov)
    for y in range(y0, y1):
        t = (y - y0) / (y1 - y0)
        a = int(alpha_max * ((1 - t) if top else t))
        d.line([(0, y), (W, y)], fill=a)
    black = Image.new('RGB', (W, H), (0, 0, 0))
    return Image.composite(black, im, ov)

def ctext(d, y, txt, font, fill, stroke=0):
    w = d.textlength(txt, font=font)
    d.text(((W - w) / 2, y), txt, font=font, fill=fill, stroke_width=stroke, stroke_fill=(0,0,0))

def pill(d, y, txt, font, bg, fg, padx=34, pady=18):
    w = d.textlength(txt, font=font)
    bb = font.getbbox(txt)
    h = bb[3] - bb[1]
    x0 = (W - w) / 2 - padx
    d.rounded_rectangle([x0, y, x0 + w + 2 * padx, y + h + 2 * pady], radius=(h + 2 * pady) // 2, fill=bg)
    d.text(((W - w) / 2, y + pady - bb[1]), txt, font=font, fill=fg)

# --- Image 1: product shot ---
im = base('i4', 300)
im = shade(im, 0, 560, 170, top=True)
d = ImageDraw.Draw(im)
ctext(d, 70, "KAVIRO", ImageFont.truetype(BOLD, 40), (255, 255, 255))
ctext(d, 140, "BUY 2, GET 1", ImageFont.truetype(XB, 118), (255, 255, 255))
ctext(d, 270, "FREE", ImageFont.truetype(XB, 150), ACCENT)
ctext(d, 440, "3 jars for $39.98", ImageFont.truetype(BOLD, 64), (255, 255, 255))
pill(d, 1220, "Free US shipping with tracking", ImageFont.truetype(MED, 38), NAVY, (255, 255, 255))
im.save(os.path.join(OUT, 'retinol-b2g1-producto.jpg'), quality=93)

# --- Image 2: unboxing (gift) ---
im = base('i5', 120)
im = shade(im, 880, H, 215, top=False)
d = ImageDraw.Draw(im)
ctext(d, 975, "BUY 2, GET 1 FREE", ImageFont.truetype(XB, 84), (255, 255, 255))
ctext(d, 1085, "Retinol & Collagen Face Cream", ImageFont.truetype(MED, 46), (255, 255, 255))
ctext(d, 1170, "3 jars for $39.98  ·  Free shipping", ImageFont.truetype(BOLD, 48), (255, 214, 102))
im.save(os.path.join(OUT, 'retinol-b2g1-rutina.jpg'), quality=93)
print('ok')
