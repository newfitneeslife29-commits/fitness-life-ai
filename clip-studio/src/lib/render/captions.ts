import type { CaptionStyle, Word } from '../project';

export interface CaptionGroup { words: Word[]; start: number; end: number }

/** Groups words into short on-screen lines, breaking on punctuation and long pauses. */
export function groupWords(words: Word[], perLine: number, maxChars = 22): CaptionGroup[] {
  const groups: CaptionGroup[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) groups.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    const chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    if (cur.length && (cur.length >= perLine || chars > maxChars || (prev && w.start - prev.end > 0.6))) flush();
    cur.push(w);
    if (/[.!?…]$/.test(w.text)) flush();
  }
  flush();
  // Keep each line on screen until the next starts (no flicker in short gaps).
  for (let i = 0; i < groups.length - 1; i++) {
    if (groups[i + 1].start - groups[i].end < 0.5) groups[i].end = groups[i + 1].start;
  }
  return groups;
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export function drawCaptions(ctx: CanvasRenderingContext2D, groups: CaptionGroup[], style: CaptionStyle, t: number, W: number, H: number) {
  const g = groups.find((x) => t >= x.start && t < x.end + 0.05);
  if (!g) return;
  const unit = Math.min(W, H) / 1080;
  const size = style.size * unit;
  ctx.save();
  ctx.font = `900 ${size}px ${style.font}, Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const words = g.words.map((w) => (style.uppercase ? w.text.toUpperCase() : w.text));
  const space = ctx.measureText(' ').width;
  // Wrap to the frame width.
  const maxW = W * 0.86;
  const lines: { idx: number; w: number }[][] = [[]];
  let lw = 0;
  words.forEach((txt, i) => {
    const ww = ctx.measureText(txt).width;
    if (lw > 0 && lw + space + ww > maxW) { lines.push([]); lw = 0; }
    lines[lines.length - 1].push({ idx: i, w: ww });
    lw += (lw > 0 ? space : 0) + ww;
  });
  const lineH = size * 1.18;
  const y0 = style.y * H - ((lines.length - 1) * lineH) / 2;
  const appear = ease((t - g.start) / 0.18);
  lines.forEach((line, li) => {
    const total = line.reduce((n, x) => n + x.w, 0) + space * (line.length - 1);
    let x = (W - total) / 2;
    const y = y0 + li * lineH;
    if (style.box) {
      ctx.fillStyle = style.box;
      const pad = size * 0.25;
      roundRect(ctx, x - pad, y - lineH / 2, total + pad * 2, lineH, size * 0.2);
      ctx.fill();
    }
    for (const { idx, w } of line) {
      const word = g.words[idx];
      const active = t >= word.start && t < word.end + 0.02;
      const spoken = t >= word.start;
      let scale = 1, dy = 0;
      if (style.anim === 'pop' && active) scale = 1 + 0.15 * (1 - ease((t - word.start) / 0.15));
      if (style.anim === 'bounce' && active) dy = -size * 0.12 * Math.sin(Math.min(1, (t - word.start) / 0.2) * Math.PI);
      if (style.anim !== 'none') scale *= 0.85 + 0.15 * appear;
      const color = style.anim === 'karaoke' ? (spoken ? style.highlight : style.color) : active ? style.highlight : style.color;
      ctx.save();
      ctx.translate(x + w / 2, y + dy);
      ctx.scale(scale, scale);
      ctx.globalAlpha = style.anim === 'none' ? 1 : appear;
      if (style.stroke) {
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = size * 0.16;
        ctx.strokeText(words[idx], -w / 2, 0);
      }
      ctx.fillStyle = color;
      ctx.fillText(words[idx], -w / 2, 0);
      ctx.restore();
      x += w + space;
    }
  });
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const ts = (s: number, sep: string) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60), ms = Math.round((s % 1) * 1000);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(sec)}${sep}${p(Math.min(999, ms), 3)}`;
};

export function toSRT(groups: CaptionGroup[]): string {
  return groups.map((g, i) => `${i + 1}\n${ts(g.start, ',')} --> ${ts(g.end, ',')}\n${g.words.map((w) => w.text).join(' ')}\n`).join('\n');
}
export function toVTT(groups: CaptionGroup[]): string {
  return 'WEBVTT\n\n' + groups.map((g) => `${ts(g.start, '.')} --> ${ts(g.end, '.')}\n${g.words.map((w) => w.text).join(' ')}\n`).join('\n');
}

/** When only phrase timing is known (e.g. TTS), spreads words by length. */
export function wordsFromText(text: string, start: number, end: number): { text: string; start: number; end: number }[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const weight = tokens.map((w) => w.length + 2 + (/[,.;:!?]$/.test(w) ? 3 : 0));
  const total = weight.reduce((a, b) => a + b, 0);
  let t = start;
  return tokens.map((w, i) => {
    const d = ((end - start) * weight[i]) / total;
    const out = { text: w, start: t, end: t + d * 0.92 };
    t += d;
    return out;
  });
}
