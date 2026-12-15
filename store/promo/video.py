import subprocess, sys, os, json
import tempfile
D = os.environ.get('PROMO_OUT') or os.path.join(tempfile.gettempdir(), 'fitness-life-promo'); os.chdir(D)
# The ad music (30 s, hit at 25 s): music-app-ad.m4a from the ads kit.
MUSIC = os.environ['PROMO_MUSIC']
def length(name):  # from the frame list: sum of the durations
    return sum(float(l.split()[1]) for l in open(f'frames/{name}/list.txt') if l.startswith('duration'))
CLIP = {n: length(n) for n in os.listdir('frames') if os.path.exists(f'frames/{n}/list.txt')}
X = 0.2  # transition
os.makedirs('seg', exist_ok=True)
def run(a): subprocess.run(['ffmpeg', '-y', '-v', 'error'] + a, check=True)

def scene(name, L, first=False):
    out = f'seg/{name}-{L:.3f}.mp4'
    if os.path.exists(out): return out
    k = min(1.0, (L - 0.45) / CLIP[name])
    st, dur = (0, 0.01) if first else (0.08, 0.3)
    fc = (f"[1:v]fps=30,scale=512:-2:flags=lanczos,crop=512:1002:0:0,setpts=PTS*{k:.4f},fps=30,tpad=stop_mode=clone:stop_duration=4,trim=duration={L},setpts=PTS-STARTPTS[clip];"
          f"[0:v][2:v]overlay=0:0[f];[f][clip]overlay=284:718:shortest=1[b];"
          f"[3:v]format=rgba,fade=in:st={st}:d={dur}:alpha=1[t];"
          f"[b][t]overlay=x=0:y='if(lt(t,{st+dur}),36*({st+dur}-t)/{dur},0)'[c];[c]format=yuv420p[v]")
    run(['-loop', '1', '-framerate', '30', '-t', str(L), '-i', 'layers/bg.png',
         '-f', 'concat', '-safe', '0', '-i', f'frames/{name}/list.txt',
         '-loop', '1', '-framerate', '30', '-t', str(L), '-i', f'layers/frame-{name}.png',
         '-loop', '1', '-framerate', '30', '-t', str(L), '-i', f'layers/text-{name}.png',
         '-filter_complex', fc, '-map', '[v]', '-t', str(L), '-r', '30', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', out])
    return out

def endcard(L):
    out = f'seg/endcard-{L:.3f}.mp4'
    n = int(L * 30)
    run(['-loop', '1', '-framerate', '30', '-t', str(L), '-i', 'layers/endcard.png', '-filter_complex',
         f"[0:v]scale=2160:3840,zoompan=z='1.06-0.06*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1080x1920:fps=30,format=yuv420p[v]",
         '-map', '[v]', '-t', str(L), '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', out])
    return out

def build(names, lens, hit, music_ss, out):
    segs = [scene(n, l, i == 0) for i, (n, l) in enumerate(zip(names, lens))]
    total = 30 - music_ss if music_ss < 15 else 15
    segs.append(endcard(total - hit + X))
    lens = list(lens) + [total - hit + X]
    args = []
    for s in segs: args += ['-i', s]
    fc, prev, acc = '', '[0:v]', lens[0]
    for i in range(1, len(segs)):
        tr = 'fadewhite' if i == len(segs) - 1 else 'smoothleft'
        d = 0.25 if tr == 'fadewhite' else X
        off = acc - d
        fc += f"{prev}[{i}:v]xfade=transition={tr}:duration={d}:offset={off:.3f}[x{i}];"
        prev = f'[x{i}]'; acc = off + lens[i]
    a = len(segs)
    fc += f"[{a}:a]atrim=0:{total},asetpts=PTS-STARTPTS,afade=t=in:d={0.01 if music_ss == 0 else 0.3},afade=t=out:st={total-1.2}:d=1.2[au]"
    run(args + ['-ss', str(music_ss), '-i', MUSIC, '-filter_complex', fc, '-map', prev, '-map', '[au]', '-t', str(total),
                '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', '30',
                '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out])
    print(out, 'endcard in at', acc - lens[-1] + (0.25 if True else 0))

ORDER = ['home', 'photo', 'trainer', 'mealplan', 'coach', 'shopping', 'fasting', 'guided', 'programs', 'weekly']
# 30 s: endcard fully in at 25.0 → scenes sum = 25 + 9*X + 0.25 - X
os.makedirs('out', exist_ok=True)
first = 3.0; rest = (25 + 8 * X + 0.25 - first) / 9
build(ORDER, [first] + [rest] * 9, 25, 0, 'out/fitness-life-premium-ad-30s.mp4')
# 15 s: hit at 10 s (music from 15 s)
first = 2.8; rest = (10 + 2 * X + 0.25 - first) / 3
build(ORDER[:4], [first] + [rest] * 3, 10, 15, 'out/fitness-life-premium-ad-15s.mp4')
