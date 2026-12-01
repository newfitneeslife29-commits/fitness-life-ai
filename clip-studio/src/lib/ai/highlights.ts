import type { Word } from '../project';

// Finds the best short clips in a long transcript. Scores combine what is
// said (hooks, questions, emotion, numbers, laughter, rare keywords) with how
// it sounds (loudness peaks, speech pace), then picks non-overlapping windows.

export interface Highlight {
  start: number;
  end: number;
  score: number;
  title: string;
  text: string;
  reasons: string[];
}

const HOOK = /\b(nunca|nadie|secreto|verdad|increíble|imposible|error|cuidado|mira|escucha|atención|importante|clave|nadie te dice|lo que pasó|never|nobody|secret|truth|incredible|impossible|mistake|careful|look|listen|important|key|what happened|the reason|here's why|por eso|la razón)\b/i;
const EMOTION = /\b(wow|guau|dios|jaja+|jeje|ja ja|lol|haha+|increíble|loco|locura|brutal|amazing|crazy|insane|shocking|sorprendente|miedo|terror|feliz|triste|lloré|amo|odio|love|hate|scared|happy|sad|cried|omg|qué)\b/i;
const LAUGH = /(\[risas?\]|\(risas?\)|\[laugh(s|ter)?\]|\(laugh(s|ter)?\)|ja(ja)+|ha(ha)+|je(je)+)/i;
const STOP = new Set('el la los las un una de del al y o que en por para con se su es lo le ya muy pero como the a an of to and or in on for with is are it this that you be was'.split(' '));

export interface Sentence { start: number; end: number; text: string; words: Word[] }

export function toSentences(words: Word[]): Sentence[] {
  const out: Sentence[] = [];
  let cur: Word[] = [];
  const flush = () => { if (cur.length) out.push({ start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.text).join(' '), words: cur }); cur = []; };
  words.forEach((w, i) => {
    const gap = i > 0 ? w.start - words[i - 1].end : 0;
    if (cur.length && gap > 1.0) flush();
    cur.push(w);
    if (/[.!?…]$/.test(w.text) || cur.length > 40) flush();
  });
  flush();
  return out;
}

function tokens(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-zñ0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? [];
}

export function scoreSentences(sents: Sentence[], energy?: { env: Float32Array; win: number }): { s: Sentence; score: number; reasons: Set<string> }[] {
  const df = new Map<string, number>();
  for (const s of sents) for (const t of new Set(tokens(s.text))) df.set(t, (df.get(t) ?? 0) + 1);
  const N = sents.length || 1;
  let meanE = 0, sdE = 1;
  if (energy) {
    const arr = Array.from(energy.env);
    meanE = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    sdE = Math.sqrt(arr.reduce((a, b) => a + (b - meanE) ** 2, 0) / Math.max(1, arr.length)) || 1;
  }
  return sents.map((s) => {
    const reasons = new Set<string>();
    let score = 0;
    const t = s.text;
    if (HOOK.test(t)) { score += 2; reasons.add('hook'); }
    if (/\?/.test(t)) { score += 1.2; reasons.add('question'); }
    if (/!/.test(t)) { score += 1; reasons.add('exclaim'); }
    if (EMOTION.test(t)) { score += 1.5; reasons.add('emotion'); }
    if (LAUGH.test(t)) { score += 2.5; reasons.add('funny'); }
    if (/\d/.test(t)) { score += 0.8; reasons.add('numbers'); }
    const toks = tokens(t);
    const idf = toks.reduce((a, w) => a + Math.log(N / (df.get(w) ?? 1)), 0) / Math.max(1, toks.length);
    score += Math.min(2, idf * 0.6);
    const dur = Math.max(0.5, s.end - s.start);
    const pace = s.words.length / dur;
    if (pace > 3.2) { score += 0.8; reasons.add('fast'); }
    if (energy) {
      const a = Math.floor(s.start / energy.win), b = Math.ceil(s.end / energy.win);
      let m = 0, n = 0;
      for (let i = a; i < b && i < energy.env.length; i++) { m += energy.env[i]; n++; }
      const z = ((n ? m / n : meanE) - meanE) / sdE;
      if (z > 0.5) { score += Math.min(2.5, z); reasons.add('loud'); }
    }
    if (s.words.length < 4) score *= 0.6;
    return { s, score, reasons };
  });
}

/** Picks up to `count` non-overlapping clips around `target` seconds long. */
export function findHighlights(words: Word[], opts: { count: number; target: number; min?: number; max?: number; energy?: { env: Float32Array; win: number } }): Highlight[] {
  const sents = toSentences(words);
  if (!sents.length) return [];
  const scored = scoreSentences(sents, opts.energy);
  const min = opts.min ?? opts.target * 0.6, max = opts.max ?? opts.target * 1.5;
  const cands: Highlight[] = [];
  for (let i = 0; i < scored.length; i++) {
    let score = 0;
    const reasons = new Set<string>();
    for (let j = i; j < scored.length; j++) {
      const dur = scored[j].s.end - scored[i].s.start;
      if (dur > max) break;
      score += scored[j].score;
      scored[j].reasons.forEach((r) => reasons.add(r));
      if (dur >= min) {
        // Strong opening line counts double: the first 3 seconds decide retention.
        const hookBonus = scored[i].score * 0.8;
        const fit = 1 - Math.abs(dur - opts.target) / opts.target * 0.5;
        const density = score / Math.max(1, j - i + 1);
        cands.push({
          start: Math.max(0, scored[i].s.start - 0.15), end: scored[j].s.end + 0.25,
          score: (density * 2 + hookBonus + score * 0.15) * fit, reasons: [...reasons],
          text: sents.slice(i, j + 1).map((x) => x.text).join(' '),
          title: titleFrom(scored.slice(i, j + 1).sort((a, b) => b.score - a.score)[0].s.text),
        });
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const picked: Highlight[] = [];
  for (const c of cands) {
    if (picked.length >= opts.count) break;
    if (picked.some((p) => c.start < p.end && c.end > p.start)) continue;
    picked.push(c);
  }
  // Normalise scores to 0..100 for display.
  const top = picked[0]?.score || 1;
  return picked.map((p) => ({ ...p, score: Math.round((p.score / top) * 100) })).sort((a, b) => a.start - b.start);
}

function titleFrom(t: string) {
  const s = t.replace(/\s+/g, ' ').trim();
  return s.length > 70 ? s.slice(0, 67).replace(/\s\S*$/, '') + '…' : s;
}

/**
 * Removes pauses longer than `maxGap` inside [start, end] using word timing.
 * Returns the kept source segments.
 */
export function removeSilences(words: Word[], start: number, end: number, maxGap = 0.6, pad = 0.12): [number, number][] {
  const ws = words.filter((w) => w.end > start && w.start < end);
  if (!ws.length) return [[start, end]];
  const segs: [number, number][] = [];
  let s = Math.max(start, ws[0].start - pad), e = Math.min(end, ws[0].end + pad);
  for (let i = 1; i < ws.length; i++) {
    if (ws[i].start - ws[i - 1].end > maxGap) { segs.push([s, e]); s = ws[i].start - pad; }
    e = Math.min(end, ws[i].end + pad);
  }
  segs.push([s, e]);
  return segs.filter(([a, b]) => b - a > 0.15);
}

/** Maps source-time words into a new timeline made of kept segments. */
export function remapWords(words: Word[], segs: [number, number][]): Word[] {
  const out: Word[] = [];
  let t = 0;
  for (const [a, b] of segs) {
    for (const w of words) if (w.start >= a - 0.01 && w.end <= b + 0.2 && w.start < b) out.push({ text: w.text, start: t + (w.start - a), end: t + Math.min(b, w.end) - a });
    t += b - a;
  }
  return out;
}
