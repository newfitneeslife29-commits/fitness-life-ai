import type { Clip, Filters, MediaClip, Project, TextClip } from '../project';
import { clipEnd, projectDuration } from '../project';
import { drawCaptions, groupWords, roundRect, type CaptionGroup } from './captions';
import { clamp, lerp } from '../util';

export interface Visual { src: CanvasImageSource; w: number; h: number }
/** Gives the frame of a media clip at a given source time (preview: <video>, export: decoded frames). */
export type VisualProvider = (clip: MediaClip, sourceTime: number) => Visual | null;

export const sourceTime = (c: MediaClip, t: number) => c.offset + (t - c.start) * c.speed;

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function filterString(f: Filters, unit: number): string {
  const parts: string[] = [];
  if (f.brightness !== 1) parts.push(`brightness(${f.brightness})`);
  if (f.contrast !== 1) parts.push(`contrast(${f.contrast})`);
  if (f.saturation !== 1) parts.push(`saturate(${f.saturation})`);
  if (f.grayscale) parts.push(`grayscale(${f.grayscale})`);
  if (f.sepia) parts.push(`sepia(${f.sepia})`);
  if (f.hue) parts.push(`hue-rotate(${f.hue}deg)`);
  if (f.blur) parts.push(`blur(${f.blur * unit}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

function focusAt(c: MediaClip, st: number): { x: number; y: number } {
  const k = c.focus;
  if (!k?.length) return { x: 0.5, y: 0.5 };
  if (st <= k[0].t) return k[0];
  for (let i = 1; i < k.length; i++) {
    if (st <= k[i].t) {
      const f = (st - k[i - 1].t) / Math.max(1e-6, k[i].t - k[i - 1].t);
      return { x: lerp(k[i - 1].x, k[i].x, f), y: lerp(k[i - 1].y, k[i].y, f) };
    }
  }
  return k[k.length - 1];
}

/** Draws a media frame into the box, with fit, focus point and Ken Burns motion. */
function drawMedia(ctx: CanvasRenderingContext2D, c: MediaClip, v: Visual, t: number, bx: number, by: number, bw: number, bh: number) {
  const p = clamp((t - c.start) / Math.max(0.001, c.duration), 0, 1);
  let scale = 1, fx = 0.5, fy = 0.5;
  if (c.kenBurns) {
    const e = ease(p);
    scale = lerp(c.kenBurns.from.scale, c.kenBurns.to.scale, e);
    fx = lerp(c.kenBurns.from.x, c.kenBurns.to.x, e);
    fy = lerp(c.kenBurns.from.y, c.kenBurns.to.y, e);
  }
  if (c.focus?.length) { const f = focusAt(c, sourceTime(c, t)); fx = f.x; fy = f.y; }
  const boxR = bw / bh, srcR = v.w / v.h;
  if (c.fit === 'contain') {
    let dw = bw, dh = bh;
    if (srcR > boxR) dh = bw / srcR; else dw = bh * srcR;
    dw *= scale; dh *= scale;
    ctx.drawImage(v.src, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
    return;
  }
  // cover: pick the source window with the box's aspect, zoomed by `scale`, centred on the focus.
  let sw = v.w, sh = v.h;
  if (srcR > boxR) sw = v.h * boxR; else sh = v.w / boxR;
  sw /= scale; sh /= scale;
  const sx = clamp(fx * v.w - sw / 2, 0, v.w - sw);
  const sy = clamp(fy * v.h - sh / 2, 0, v.h - sh);
  ctx.drawImage(v.src, sx, sy, sw, sh, bx, by, bw, bh);
}

function transitionAlpha(c: Clip, t: number, W: number, H: number, ctx: CanvasRenderingContext2D): number {
  const tr = c.transition;
  if (!tr || tr.type === 'none' || tr.duration <= 0) return 1;
  const p = (t - c.start) / tr.duration;
  if (p >= 1) return 1;
  const e = ease(clamp(p, 0, 1));
  switch (tr.type) {
    case 'fade': return e;
    case 'zoom': {
      const s = lerp(1.25, 1, e);
      ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
      return e;
    }
    case 'slide-left': ctx.translate((1 - e) * W, 0); return 1;
    case 'slide-up': ctx.translate(0, (1 - e) * H); return 1;
    case 'wipe': ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip(); return 1;
    case 'blur': ctx.filter = `blur(${(1 - e) * 24 * (Math.min(W, H) / 1080)}px)`; return e;
  }
  return 1;
}

function textLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function drawText(ctx: CanvasRenderingContext2D, c: TextClip, t: number, W: number, H: number) {
  const s = c.style;
  const unit = Math.min(W, H) / 1080;
  const size = s.size * unit;
  const local = t - c.start;
  const remain = clipEnd(c) - t;
  let alpha = 1, scale = 1, dy = 0, text = c.text;
  const inP = clamp(local / 0.35, 0, 1);
  const outP = clamp(remain / 0.25, 0, 1);
  switch (s.anim) {
    case 'fade': alpha = Math.min(inP, outP); break;
    case 'pop': scale = local < 0.35 ? 0.6 + 0.4 * (1 - Math.pow(1 - inP, 3)) + 0.08 * Math.sin(inP * Math.PI) : 1; alpha = Math.min(1, inP * 3, outP); break;
    case 'slide-up': dy = (1 - (1 - Math.pow(1 - inP, 3))) * size; alpha = Math.min(inP, outP); break;
    case 'typewriter': text = c.text.slice(0, Math.ceil(c.text.length * clamp(local / Math.max(0.5, c.duration * 0.5), 0, 1))); break;
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${s.weight} ${size}px ${s.font}, Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = s.align;
  ctx.lineJoin = 'round';
  const lines = textLines(ctx, text, W * 0.88);
  const lineH = size * 1.15;
  const cx = s.x * W, cy = s.y * H + dy;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const y0 = -((lines.length - 1) * lineH) / 2;
  if (s.bg) {
    const maxw = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const pad = size * 0.35;
    const left = s.align === 'center' ? -maxw / 2 : s.align === 'left' ? 0 : -maxw;
    ctx.fillStyle = s.bg;
    roundRect(ctx, left - pad, y0 - lineH / 2 - pad / 2, maxw + pad * 2, lines.length * lineH + pad, size * 0.25);
    ctx.fill();
  }
  if (s.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.06; }
  lines.forEach((l, i) => {
    const y = y0 + i * lineH;
    if (s.strokeWidth > 0 && s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.strokeWidth * unit * 2; ctx.strokeText(l, 0, y); }
    ctx.fillStyle = s.color;
    ctx.fillText(l, 0, y);
  });
  ctx.restore();
}

const groupCache = new WeakMap<object, CaptionGroup[]>();
function captionGroups(p: Project): CaptionGroup[] {
  const key = p.captions.words;
  let g = groupCache.get(key);
  if (!g) { g = groupWords(p.captions.words, p.captions.style.wordsPerLine); groupCache.set(key, g); }
  return g;
}

/** Visual clips visible at time t, back to front: media tracks (lower first), then text tracks on top. */
export function visibleClips(p: Project, t: number): Clip[] {
  const out: Clip[] = [];
  const order = [...p.tracks].reverse();
  for (const pass of ['media', 'text'] as const) {
    for (const tr of order) {
      if (tr.hidden || tr.kind === 'audio' || (pass === 'text') !== (tr.kind === 'text')) continue;
      out.push(...tr.clips.filter((c) => c.type !== 'audio' && t >= c.start && t < clipEnd(c)).sort((a, b) => a.start - b.start));
    }
  }
  return out;
}

export function renderFrame(ctx: CanvasRenderingContext2D, p: Project, t: number, W: number, H: number, visual: VisualProvider) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  if (p.background.type === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, p.background.color); g.addColorStop(1, p.background.color2);
    ctx.fillStyle = g;
  } else ctx.fillStyle = p.background.color;
  ctx.fillRect(0, 0, W, H);
  const unit = Math.min(W, H) / 1080;
  for (const c of visibleClips(p, t)) {
    ctx.save();
    const a = transitionAlpha(c, t, W, H, ctx);
    if (c.type === 'text') {
      ctx.globalAlpha = a;
      drawText(ctx, c, t, W, H);
    } else {
      const mc = c as MediaClip;
      const v = visual(mc, sourceTime(mc, t));
      if (v && v.w > 0 && v.h > 0) {
        let fade = 1;
        if (mc.fadeIn > 0) fade = Math.min(fade, (t - mc.start) / mc.fadeIn);
        if (mc.fadeOut > 0) fade = Math.min(fade, (clipEnd(mc) - t) / mc.fadeOut);
        ctx.globalAlpha = clamp(a * fade * (mc.opacity ?? 1), 0, 1);
        const f = filterString(mc.filters, unit);
        if (f !== 'none') ctx.filter = ctx.filter && ctx.filter !== 'none' ? `${ctx.filter} ${f}` : f;
        const b = mc.box;
        if (b) {
          const bx = b.x * W, by = b.y * H, bw = b.w * W, bh = b.h * H;
          ctx.save(); roundRect(ctx, bx, by, bw, bh, 18 * unit); ctx.clip();
          drawMedia(ctx, mc, v, t, bx, by, bw, bh);
          ctx.restore();
        } else drawMedia(ctx, mc, v, t, 0, 0, W, H);
      }
    }
    ctx.restore();
  }
  const ov = p.overlays;
  if (ov?.vignette) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (p.captions.enabled && p.captions.words.length) drawCaptions(ctx, captionGroups(p), p.captions.style, t, W, H);
  if (ov?.progressBar) {
    const total = projectDuration(p);
    const h = Math.max(4, 7 * unit);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, 0, W, h);
    ctx.fillStyle = ov.accent || '#ffb066'; ctx.fillRect(0, 0, W * clamp(t / Math.max(0.1, total), 0, 1), h);
  }
  ctx.restore();
}
