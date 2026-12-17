#!/usr/bin/env python3
"""Rompe vidrios BA v2: clips reales de Higgsfield (grok_video) + música ElevenLabs + voz en bosnio.
Enfoque: romper el vidrio LATERAL del carro; cortador de cinturón secundario.
Uso: python3 montaje_rv2.py [rv-staklo-puca | rv-hook-vrh]"""
import os, sys, subprocess
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D)
import montaje_rv as base
from montaje_rv import T, run, card_png, AI
# promo (dic 17): Platiš 1, dobiješ 2 — 55 KM, descuento automático BxGy en la tienda
CARD = (("1 + 1 GRATIS", "Platiš 1, dobiješ 2", "55 KM"), [("Kupi 2, dobiješ 4", "110 KM")], "g1")
from montaje import text_filter
C = os.path.join(D, "clips"); TMP = os.path.join(D, "tmp2"); os.makedirs(TMP, exist_ok=True)
VO = os.path.join(C, "vo.mp3"); VO2 = os.path.join(C, "vo_oferta.mp3"); MUSIC = os.path.join(C, "music.mp3")
# frases de vo.mp3 (inicio, fin) según silencedetect
PH = [(0.0, 1.39), (1.82, 4.40), (4.86, 6.01), (6.50, 8.70), (9.19, 11.84), (0.0, 4.13)]  # última: vo_oferta.mp3 "Platiš jedan, drugi dobiješ gratis. Besplatna dostava."

# (clip, desde, duración, volumen audio nativo, textos)
VIDS = {
 "rv-staklo-puca": dict(segs=[
   ("v12_grok", 0.0, 2.2, 0.0, [T("Vrata se ne otvaraju?", 200, 0.15, 2.2, size=70)]),
   ("v13_tip", 0.0, 3.2, 0.7, [T("Jedan pritisak u ugao", 200, 0.0, 3.2, size=68), T("bočnog stakla", 290, 0.0, 3.2, size=68)]),
   ("v12_grok", 1.8, 2.5, 0.7, [T("...i staklo puca", 200, 0.0, 2.5, size=72)]),
   ("v14_scrap", 0.0, 2.0, 0.0, [T("Za bočna stakla auta", 200, 0.0, 2.0, size=64)]),
   ("v16_belt", 0.5, 3.0, 0.0, [T("Skriveni nož za pojas", 200, 0.1, 3.0, size=68)]),
   ("v15_console", 0.3, 3.3, 0.0, [T("Uvijek na dohvat ruke", 200, 0.1, 3.3, size=68)]),
   ("CARD", 0, 4.6, 0.0, None)],
   vo=[0.2, 1.4, 4.1, 10.2, 13.1, 16.5]),
 # versión con gancho: primero el primer plano de la punta rompiendo el vidrio
 "rv-hook-vrh": dict(segs=[
   ("v13_tip", 0.6, 2.6, 0.8, [T("Jedan pritisak...", 200, 0.0, 2.6, size=72)]),
   ("v12_grok", 1.8, 2.4, 0.7, [T("...i staklo puca", 200, 0.0, 2.4, size=72)]),
   ("v14_scrap", 0.0, 2.2, 0.0, [T("Vrata se ne otvaraju?", 200, 0.0, 2.2, size=68), T("Izađi kroz bočno staklo", 1620, 0.2, 2.2, "small", size=44)]),
   ("v16_belt", 0.5, 3.0, 0.0, [T("Skriveni nož za pojas", 200, 0.1, 3.0, size=68)]),
   ("v15_console", 0.3, 3.3, 0.0, [T("Uvijek na dohvat ruke", 200, 0.1, 3.3, size=68)]),
   ("CARD", 0, 4.6, 0.0, None)],
   # frases: 0 y 1 se omiten en el gancho, se usa solo "i staklo puca" y desde "Vrata…"
   vo=[5.1, None, 2.75, 7.5, 10.4, 13.7]),
  # 3.er video: oferta 1+1 como regalo
 "rv-1plus1-poklon": dict(segs=[
   ("v13_tip", 0.0, 3.0, 0.7, [T("1 + 1 GRATIS", 200, 0.0, 3.0, size=86), T("Platiš 1, dobiješ 2", 1620, 0.2, 3.0, "small", size=48)]),
   ("v12_grok", 1.8, 2.4, 0.7, [T("Jedan za tvoj auto", 200, 0.0, 2.4, size=70)]),
   ("v15_console", 0.3, 3.0, 0.0, [T("Jedan za nekog", 200, 0.0, 3.0, size=70), T("koga voliš", 290, 0.0, 3.0, size=70)]),
   ("v16_belt", 0.5, 2.6, 0.0, [T("+ skriveni nož za pojas", 200, 0.1, 2.6, size=64)]),
   ("CARD", 0, 4.6, 0.0, None)],
   vo=[None, 0.2, 3.05, 8.5, 5.6, 11.2]),
}

def seg(k, i, clip, ss, dur, texts):
    out = os.path.join(TMP, f"{k}_{i}.mp4")
    vf = ("scale=1080:1920:flags=lanczos,fps=30,eq=saturation=0.98,noise=alls=3:allf=t[b];[b][1:v]overlay=0:0"
          + ("," + ",".join(text_filter(*t) for t in texts) if texts else "") + ",format=yuv420p[v]")
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss}", "-t", f"{dur}", "-i", os.path.join(C, f"{clip}.mp4"),
         "-i", os.path.join(D, "grad.png"), "-filter_complex", "[0:v]" + vf, "-map", "[v]", "-map", "0:a",
         "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-t", f"{dur}", out])
    return out

def card(k, dur):
    hl, rows, g = CARD
    png = os.path.join(TMP, f"card_{k}.png"); card_png("BESPLATNA DOSTAVA", hl, rows, png)
    bg = os.path.join(TMP, f"{k}_cardbg.mp4"); base.frame(g, dur, bg, dark=True)
    out = os.path.join(TMP, f"{k}_card.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-i", bg, "-loop", "1", "-i", png, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
         "-t", f"{dur}", "-filter_complex", "[1:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1[c];[0:v][c]overlay=0:0,fps=30,format=yuv420p[v]",
         "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-ar", "48000", out])
    return out

def build(k):
    cfg = VIDS[k]; parts = []
    for i, (clip, ss, dur, nv, texts) in enumerate(cfg["segs"]):
        parts.append((card(k, dur) if clip == "CARD" else seg(k, i, clip, ss, dur, texts), dur, nv))
    total = sum(d for _, d, _ in parts); n = len(parts)
    ins = sum([["-i", p] for p, _, _ in parts], []) + ["-i", MUSIC] + ["-i", VO] + ["-i", VO2]
    fc = []
    # video: cortes secos (más ritmo de anuncio real)
    fc.append("".join(f"[{i}:v]" for i in range(n)) + f"concat=n={n}:v=1:a=0[v]")
    # audio nativo de los clips (golpe/cristales) solo donde nv>0
    for i, (_, d, nv) in enumerate(parts):
        fc.append(f"[{i}:a]atrim=0:{d},asetpts=PTS-STARTPTS,volume={nv}[na{i}]")
    fc.append("".join(f"[na{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1[nat]")
    # voz: cada frase colocada en su momento
    vo = [(j, t) for j, t in enumerate(cfg["vo"]) if t is not None]
    last = len(PH) - 1; vo1 = [(j, t) for j, t in vo if j != last]
    fc.append(f"[{n + 1}:a]asplit={len(vo1)}" + "".join(f"[s{j}]" for j, _ in vo1))
    fc.append(f"[{n + 2}:a]anull[s{last}]")
    for j, t in vo:
        a, b = PH[j]
        fc.append(f"[s{j}]atrim={max(a - 0.05, 0):.2f}:{b + 0.08:.2f},asetpts=PTS-STARTPTS,afade=t=out:st={b - a + 0.03:.2f}:d=0.08,"
                  f"adelay={int(t * 1000)}|{int(t * 1000)},volume=1.6[p{j}]")
    fc.append("".join(f"[p{j}]" for j, _ in vo) + f"amix=inputs={len(vo)}:normalize=0,apad,atrim=0:{total}[voz]")
    fc.append("[voz]asplit[voz1][vsc]")
    fc.append(f"[{n}:a]atrim=0:{total},asetpts=PTS-STARTPTS,volume=0.9,afade=t=out:st={total - 1.0:.2f}:d=1.0[mus]")
    fc.append("[mus][vsc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350[mduck]")
    fc.append(f"[mduck][voz1][nat]amix=inputs=3:normalize=0,loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000[a]")
    out = os.path.join(D, f"kaviro-{k}.mp4")
    run(["ffmpeg", "-y", "-v", "error"] + ins + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", f"{total}", out])
    run(["exiftool", "-overwrite_original", "-q", AI, out]); print("ok", out, f"{total:.1f}s")

if __name__ == "__main__":
    for k in sys.argv[1:] or list(VIDS): build(k)
