import subprocess, sys, os, json
import tempfile
D = os.environ.get('PROMO_OUT') or os.path.join(tempfile.gettempdir(), 'fitness-life-promo'); os.chdir(D)
# The music, already cut to length with its hit on the end card (see README):
# 30 s with the hit at 24.375 s, and 15 s with the hit at 11.25 s.
MUSIC30, MUSIC15 = os.environ['PROMO_MUSIC30'], os.environ['PROMO_MUSIC15']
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

def build(names, lens, hit, music, total, out):
    segs = [scene(n, l, i == 0) for i, (n, l) in enumerate(zip(names, lens))]
    segs.append(endcard(total - hit + 0.25))
    lens = list(lens) + [total - hit + 0.25]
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
    fc += f"[{a}:a]apad,atrim=0:{total}[au]"
    run(args + ['-i', music, '-filter_complex', fc, '-map', prev, '-map', '[au]', '-t', str(total),
                '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', '30',
                '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out])
    print(out, 'endcard fully in at', round(acc - lens[-1] + 0.25, 3), 'ends', round(acc, 3))

ORDER = ['home', 'photo', 'trainer', 'mealplan', 'coach', 'shopping', 'fasting', 'guided', 'programs', 'weekly']
os.makedirs('out', exist_ok=True)
# 30 s: the end card is fully in on the music's bar at 24.375 s
# 128 BPM (a beat is 0.46875 s): every cut starts on a beat
B = 0.46875
HIT = 52 * B
build(ORDER, [6 * B + X] + [5 * B + X] * 8 + [6 * B], HIT, MUSIC30, 30, 'out/fitness-life-premium-ad-30s.mp4')
HIT = 24 * B
build(ORDER[:4], [6 * B + X] * 3 + [6 * B], HIT, MUSIC15, 15, 'out/fitness-life-premium-ad-15s.mp4')
