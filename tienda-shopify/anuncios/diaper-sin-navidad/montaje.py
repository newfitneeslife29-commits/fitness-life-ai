#!/usr/bin/env python3
"""Mochila pañalera sin Navidad: escenas 1, 4 y 5 regeneradas sin árbol; audio del video evergreen."""
import subprocess, os, importlib.util
D = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(D, "..", "diaper2")
spec = importlib.util.spec_from_file_location("ev", os.path.join(D, "..", "diaper-evergreen", "montage_evergreen.py"))
ev = importlib.util.module_from_spec(spec); spec.loader.exec_module(ev)
S = ev.SCENES
LAST = 7.63
srcs = [os.path.join(D, "n0.mp4"), os.path.join(P, "c1.mp4"), os.path.join(P, "c2.mp4"), os.path.join(D, "n3.mp4"), os.path.join(D, "n4.mp4")]
zoom = [1.0, 1.0, 1.15, 1.0, 1.0]   # c2: recorta los adornos de las esquinas
parts = []
for i, (src, (_, dur, texts)) in enumerate(zip(srcs, S)):
    if i == 4:
        dur = LAST; texts = [(a, b, c, d, e, LAST, h) for (a, b, c, d, e, g, h) in texts]
    L = ev.probe(src); vf = []
    if dur > L - 0.05: vf.append(f"setpts=PTS*{(dur + 0.1) / L:.4f}")
    z = zoom[i]
    vf += [f"scale={int(1080*z)}:{int(1920*z)}:force_original_aspect_ratio=increase", "crop=1080:1920", "fps=30", "format=yuv420p"]
    seg = os.path.join(D, f"seg{i}.mp4")
    fcx = f"[0:v]{','.join(vf)}[b];[b][1:v]overlay=0:0[o];[o]{','.join(ev.text_filter(*t) for t in texts)}[v]"
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",src,"-i",os.path.join(P,"grad.png"),"-t",str(dur),"-an","-filter_complex",fcx,
                    "-map","[v]","-c:v","libx264","-preset","medium","-crf","18","-r","30",seg], check=True)
    parts.append((seg, dur))
inputs = []
for s, _ in parts: inputs += ["-i", s]
fc = []; prev = "[0:v]"; off = 0.0
for i in range(1, len(parts)):
    off += parts[i-1][1] - ev.XF
    fc.append(f"{prev}[{i}:v]xfade=transition=fade:duration={ev.XF}:offset={off:.2f}[v{i}]"); prev = f"[v{i}]"
audio = os.path.join(D, "..", "diaper-evergreen", "kaviro_diaper_evergreen.mp4")
out = os.path.join(D, "kaviro_diaper_sin_navidad.mp4")
subprocess.run(["ffmpeg","-y","-loglevel","error"] + inputs + ["-i", audio, "-filter_complex", ";".join(fc), "-map", prev, "-map", f"{len(parts)}:a",
                "-c:v","libx264","-preset","medium","-crf","20","-pix_fmt","yuv420p","-c:a","copy","-shortest","-movflags","+faststart", out], check=True)
print("ok", out)
