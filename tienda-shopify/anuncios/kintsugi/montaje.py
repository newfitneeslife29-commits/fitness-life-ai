#!/usr/bin/env python3
"""Anuncio Kintsugi: historia emocional, texto serif elegante, sin voz, musica de piano."""
import subprocess, os
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(D, "gen")
SERIF_I = "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"
SERIF_B = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
SANS_B = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
SANS_XB = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
XF = 0.6

def esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")

def make_grad():
    g = os.path.join(D, "grad.png")
    img = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0)); px = img.load()
    for y in range(1920):
        a = 0
        if y > 1050:
            a = int(200 * ((y - 1050) / 870) ** 1.3)
        if y < 260:
            a = max(a, int(110 * (1 - y / 260)))
        for x in range(1080):
            px[x, y] = (0, 0, 0, a)
    img.save(g); return g

def txt(t, font, size, y, a, b, color="white", fade_out=True):
    fo = f"if(gt(t,{b-0.5}),({b}-t)/0.5,1)" if fade_out else "1"
    alpha = f"if(lt(t,{a}),0,if(lt(t,{a+0.6}),(t-{a})/0.6,{fo}))"
    return (f"drawtext=fontfile='{font}':text='{esc(t)}':fontsize={size}:fontcolor={color}:"
            f"x=(w-text_w)/2:y={y}:alpha='{alpha}':enable='between(t,{a},{b})':"
            f"shadowcolor=black@0.6:shadowx=0:shadowy=3")

def boxed(t, font, size, y, a, b, fg, bg):
    alpha = f"if(lt(t,{a}),0,if(lt(t,{a+0.4}),(t-{a})/0.4,1))"
    return (f"drawtext=fontfile='{font}':text='{esc(t)}':fontsize={size}:fontcolor={fg}:"
            f"x=(w-text_w)/2:y={y}:alpha='{alpha}':enable='between(t,{a},{b})':box=1:boxcolor={bg}:boxborderw=24")

def probe(f):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f]).decode().strip())

# (fuente, tipo, duracion, textos)
SCENES = [
    ("k0_broken.png", "img", 5.0, [txt("My grandma’s favorite cup broke…", SERIF_I, 64, 1560, 0.5, 5.0)]),
    ("k2_hands.png", "img", 4.6, [txt("I couldn’t throw it away.", SERIF_I, 66, 1560, 0.4, 4.6)]),
    ("clip_gold.mp4", "vid", 5.0, [txt("So we gave it a second life.", SERIF_I, 66, 1560, 0.4, 5.0)]),
    ("clip_done.mp4", "vid", 5.0, [txt("Now it’s even more beautiful.", SERIF_I, 64, 1560, 0.4, 5.0)]),
    ("k1_kit.png", "img", 6.2, [
        txt("Some things are worth keeping.", SERIF_I, 64, 150, 0.3, 6.2, color="0x3A2410", fade_out=False).replace("shadowcolor=black@0.6","shadowcolor=white@0.5"),
        txt("Gold Kintsugi Repair Kit", SERIF_B, 64, 1380, 1.0, 6.2, fade_out=False),
        boxed("1 kit $50.83  ·  2 kits $84", SANS_B, 50, 1500, 1.5, 6.2, "0x1A1208", "0xE7C873@0.96"),
        boxed("Free shipping  ·  Shop now", SANS_XB, 40, 1635, 2.0, 6.2, "white", "0x1A1208@0.85"),
    ]),
]

def main(out="kaviro_kintsugi_story.mp4"):
    grad = make_grad(); parts = []
    for i, (f, kind, dur, texts) in enumerate(SCENES):
        src = os.path.join(G, f); seg = os.path.join(D, f"seg{i}.mp4")
        frames = int(dur * 30)
        if kind == "img":
            zin = (i % 2 == 0)
            z = "min(zoom+0.0007,1.10)" if zin else "if(eq(on,0),1.10,max(zoom-0.0007,1.0))"
            base = (f"[0:v]scale=1188:2112:force_original_aspect_ratio=increase,crop=1188:2112,"
                    f"zoompan=z='{z}':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30,format=yuv420p[b]")
            inp = ["-loop", "1", "-i", src]
        else:
            L = probe(src); vf = []
            if dur > L - 0.05: vf.append(f"setpts=PTS*{(dur+0.1)/L:.4f}")
            vf += ["scale=1080:1920:force_original_aspect_ratio=increase", "crop=1080:1920", "fps=30", "format=yuv420p"]
            base = "[0:v]" + ",".join(vf) + "[b]"
            inp = ["-i", src]
        fc = base + f";[b][1:v]overlay=0:0[o];[o]" + ",".join(texts) + "[v]"
        subprocess.run(["ffmpeg","-y","-loglevel","error"] + inp + ["-i", grad, "-t", str(dur), "-an",
                        "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", "30", seg], check=True)
        parts.append((seg, dur))
    inputs = []
    for s, _ in parts: inputs += ["-i", s]
    fc = []; prev = "[0:v]"; off = 0.0
    for i in range(1, len(parts)):
        off += parts[i-1][1] - XF
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
    total = sum(d for _, d in parts) - XF * (len(parts) - 1)
    n = len(parts)
    music = os.path.join(G, "music.mp3")
    fcs = ";".join(fc) + (f";[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,volume=0.9,"
                          f"afade=t=in:d=1.0,afade=t=out:st={total-1.8:.2f}:d=1.8,alimiter=limit=0.95[a]")
    cmd = ["ffmpeg","-y","-loglevel","error"] + inputs + ["-i", music, "-filter_complex", fcs,
           "-map", prev, "-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-c:v", "libx264", "-preset", "medium",
           "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", os.path.join(D, out)]
    subprocess.run(cmd, check=True)
    print("ok", out, f"{total:.2f}s")

if __name__ == "__main__":
    main()
