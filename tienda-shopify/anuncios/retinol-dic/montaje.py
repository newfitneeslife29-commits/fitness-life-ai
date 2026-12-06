#!/usr/bin/env python3
"""Retinol diciembre: 5 videos re-editados con la oferta nueva
(1 jar $24.99 · 2 jars $49.99 · 90-day treatment 3 jars $59.98 · free shipping).
Uso: python3 montaje.py [nombre ...]"""
import subprocess, sys, os
D = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(D, "..", "retinol-v2")
H2 = os.path.join(D, "..", "retinol-hallie2")
B = "/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf"
XB = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
MED = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
if not os.path.exists(MED): MED = "/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf"
XF = 0.35
GRAD = os.path.join(V2, "grad.png")
MUSIC = os.path.join(V2, "music.mp3")

def offer(d):
    return [
        ("90-DAY TREATMENT", XB, 44, 215, 0.1, d, "pill"),
        ("1 jar  $24.99", B, 52, 305, 0.3, d, "card"),
        ("2 jars  $49.99", B, 52, 400, 0.5, d, "card"),
        ("3 jars  $59.98  ·  Best value", B, 64, 500, 0.7, d, "hl"),
        ("Free shipping  ·  kavirostore.store", XB, 38, 620, 1.0, d, "pill_accent"),
    ]

VIDEOS = {
    "A": ("vozA.wav", [
        (f"{V2}/c0.mp4", 5.5, [("My skin looked so tired", B, 74, 1360, 0.2, 5.5, "big"),
                               ("...until I found this", B, 74, 1450, 0.8, 5.5, "big")]),
        (f"{V2}/c1.mp4", 5.5, [("Retinol + Collagen", B, 80, 240, 0.2, 5.5, "big"),
                               ("+ Hyaluronic Acid", B, 80, 335, 0.4, 5.5, "big"),
                               ("Rich, silky, never greasy", MED, 44, 440, 0.8, 5.5, "small")]),
        (f"{V2}/c2.mp4", 5.5, [("Morning & night", B, 80, 1490, 0.2, 5.5, "big"),
                               ("Just a little goes a long way", MED, 44, 1590, 0.6, 5.5, "small")]),
        (f"{V2}/c3.mp4", 5.5, [("Softer, hydrated,", B, 80, 1440, 0.2, 5.5, "big"),
                               ("smoother-looking skin", B, 76, 1535, 0.4, 5.5, "big")]),
        (f"{V2}/c4.mp4", 5.0, offer(5.0)),
    ]),
    "B": ("vozB.wav", [
        (f"{V2}/c5.mp4", 3.2, [("My new favorite", B, 80, 1400, 0.15, 3.2, "big"),
                               ("face cream just arrived", B, 74, 1495, 0.35, 3.2, "big")]),
        (f"{V2}/c1.mp4", 5.5, [("3 in 1 jar:", B, 80, 220, 0.2, 5.5, "big"),
                               ("Retinol · Collagen · Hyaluronic Acid", MED, 44, 320, 0.4, 5.5, "small")]),
        (f"{V2}/c3.mp4", 5.5, [("Feels rich & silky", B, 80, 1440, 0.2, 5.5, "big"),
                               ("Hydrated all day", B, 80, 1535, 0.4, 5.5, "big")]),
        (f"{V2}/c2.mp4", 5.5, [("Day & night formula", B, 80, 1490, 0.2, 5.5, "big"),
                               ("Part of my routine now", MED, 44, 1590, 0.6, 5.5, "small")]),
        (f"{V2}/c4.mp4", 5.0, offer(5.0)),
    ]),
    "hallie": ("hallie.wav", [
        (f"{H2}/c0.mp4", 3.6, [("Your new favorite", B, 92, 300, 0.3, 3.6, "big"),
                               ("face cream", B, 92, 400, 0.5, 3.6, "big"),
                               ("Free shipping on every order", MED, 46, 525, 0.8, 3.6, "small")]),
        (f"{H2}/c1.mp4", 3.6, [("Retinol + Collagen", B, 78, 250, 0.2, 3.6, "big"),
                               ("+ Hyaluronic Acid", B, 78, 345, 0.4, 3.6, "big"),
                               ("Morning routine", MED, 50, 1380, 0.3, 3.6, "pill")]),
        (f"{H2}/c2.mp4", 3.6, [("Day & night formula", B, 78, 250, 0.2, 3.6, "big"),
                               ("Deep hydration, smoother-looking skin", MED, 44, 350, 0.4, 3.6, "small"),
                               ("Night routine", MED, 50, 1380, 0.3, 3.6, "pill")]),
        (f"{H2}/c3.mp4", 3.6, [("Made for every", B, 82, 250, 0.2, 3.6, "big"),
                               ("skincare routine", B, 82, 345, 0.4, 3.6, "big")]),
        (f"{V2}/c4.mp4", 5.0, offer(5.0)),
    ]),
    "emily": ("emily.wav", [
        (f"{H2}/c1.mp4", 3.6, [("The cream I reach for", B, 82, 300, 0.2, 3.6, "big"),
                               ("every single day", B, 82, 395, 0.4, 3.6, "big")]),
        (f"{H2}/c3.mp4", 3.6, [("Retinol · Collagen", B, 80, 250, 0.2, 3.6, "big"),
                               ("Hyaluronic Acid", B, 80, 345, 0.4, 3.6, "big")]),
        (f"{H2}/c0.mp4", 3.6, [("Rich, silky texture", B, 80, 250, 0.2, 3.6, "big"),
                               ("Never greasy", MED, 46, 355, 0.5, 3.6, "small")]),
        (f"{H2}/c2.mp4", 3.6, [("Morning & night", B, 82, 250, 0.2, 3.6, "big"),
                               ("Deep hydration all day", MED, 46, 355, 0.5, 3.6, "small")]),
        (f"{V2}/c4.mp4", 5.0, offer(5.0)),
    ]),
    "rutina": (None, [
        (f"{V2}/c5.mp4", 3.0, [("POV: your 90-day", B, 84, 1380, 0.15, 3.0, "big"),
                               ("skincare reset", B, 84, 1475, 0.35, 3.0, "big")]),
        (f"{V2}/c2.mp4", 3.6, [("Step 1: a little cream", B, 74, 1490, 0.2, 3.6, "big"),
                               ("morning & night", MED, 46, 1590, 0.5, 3.6, "small")]),
        (f"{H2}/c2.mp4", 3.6, [("Step 2: massage it in", B, 74, 250, 0.2, 3.6, "big"),
                               ("Retinol · Collagen · Hyaluronic Acid", MED, 42, 350, 0.5, 3.6, "small")]),
        (f"{V2}/c3.mp4", 3.6, [("Step 3: repeat for 90 days", B, 70, 1440, 0.2, 3.6, "big"),
                               ("1 jar lasts about a month", MED, 46, 1540, 0.5, 3.6, "small")]),
        (f"{V2}/c4.mp4", 5.5, offer(5.5)),
    ]),
}

def esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")

def text_filter(t, font, size, y, a, b, style):
    alpha = f"if(lt(t,{a}),0,if(lt(t,{a+0.25}),(t-{a})/0.25,1))"
    c = f"fontfile='{font}':text='{esc(t)}':fontsize={size}:x=(w-text_w)/2:y={y}:alpha='{alpha}':enable='between(t,{a},{b})'"
    return {
        "big": f"drawtext={c}:fontcolor=white:shadowcolor=black@0.55:shadowx=0:shadowy=3:borderw=2:bordercolor=black@0.25",
        "small": f"drawtext={c}:fontcolor=white:shadowcolor=black@0.6:shadowx=0:shadowy=2:box=1:boxcolor=black@0.35:boxborderw=18",
        "pill": f"drawtext={c}:fontcolor=white:box=1:boxcolor=0x0B1220@0.85:boxborderw=22",
        "pill_accent": f"drawtext={c}:fontcolor=white:box=1:boxcolor=0xFF4F2E@0.95:boxborderw=26",
        "card": f"drawtext={c}:fontcolor=0x0B1220:box=1:boxcolor=white@0.92:boxborderw=22",
        "hl": f"drawtext={c}:fontcolor=0x0B1220:box=1:boxcolor=0xFFD43B@0.95:boxborderw=20",
    }[style]

def probe(f):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f]).decode())

def build(name):
    voice, scenes = VIDEOS[name]
    scenes = list(scenes)
    if voice:
        voice = os.path.join(D, voice)
        vlen = probe(voice) + 0.9
        pre = sum(d for _, d, _ in scenes[:-1]) - XF * (len(scenes) - 1)
        last = max(scenes[-1][1], round(vlen - pre, 2))
        f, d0, t = scenes[-1]
        scenes[-1] = (f, last, [(a, b_, c, d, e, (last if g == d0 else g), h) for (a, b_, c, d, e, g, h) in t])
    parts = []
    for i, (src, dur, texts) in enumerate(scenes):
        seg = os.path.join(D, f"seg_{name}{i}.mp4")
        L = probe(src); vf = []
        if dur > L - 0.05: vf.append(f"setpts=PTS*{(dur + 0.1) / L:.4f}")
        vf += ["scale=1080:1920:force_original_aspect_ratio=increase", "crop=1080:1920", "fps=30", "format=yuv420p"]
        fcx = f"[0:v]{','.join(vf)}[b];[b][1:v]overlay=0:0[o];[o]{','.join(text_filter(*t) for t in texts)}[v]"
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",src,"-i",GRAD,"-t",str(dur),"-an","-filter_complex",fcx,
                        "-map","[v]","-c:v","libx264","-preset","medium","-crf","18","-r","30",seg], check=True)
        parts.append((seg, dur))
    inputs = []
    for s, _ in parts: inputs += ["-i", s]
    fc = []; prev = "[0:v]"; off = 0.0
    for i in range(1, len(parts)):
        off += parts[i-1][1] - XF
        fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
    fcs = ";".join(fc); n = len(parts)
    total = sum(d for _, d in parts) - XF * (n - 1)
    cmd = ["ffmpeg","-y","-loglevel","error"] + inputs
    if voice:
        cmd += ["-stream_loop","-1","-i",MUSIC,"-i",voice]
        fcs += (f";[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,volume=0.14,afade=t=in:d=0.5,afade=t=out:st={total-1.2:.2f}:d=1.2[m]"
                f";[{n+1}:a]adelay=400|400,volume=1.6,highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=120[vo]"
                f";[m][vo]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]")
    else:
        cmd += ["-stream_loop","-1","-i",MUSIC]
        fcs += f";[{n}:a]atrim=0:{total:.2f},asetpts=PTS-STARTPTS,afade=t=in:d=0.5,afade=t=out:st={total-1.2:.2f}:d=1.2,volume=0.8[a]"
    out = os.path.join(D, f"kaviro-retinol-{name}-90day.mp4")
    cmd += ["-filter_complex",fcs,"-map",prev,"-map","[a]","-c:a","aac","-b:a","192k","-c:v","libx264","-preset","medium",
            "-crf","20","-pix_fmt","yuv420p","-movflags","+faststart",out]
    subprocess.run(cmd, check=True)
    print("ok", out, f"{total:.2f}s")

if __name__ == "__main__":
    for nm in (sys.argv[1:] or list(VIDEOS)): build(nm)
