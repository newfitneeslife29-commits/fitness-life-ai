import { describe, expect, it } from 'vitest';
import { findHighlights, removeSilences, remapWords, toSentences } from './ai/highlights';
import { groupWords, toSRT, wordsFromText } from './render/captions';
import { newProject, mediaClip, splitClip, outputSize, projectDuration } from './project';
import { templateIdeas, CATEGORIES } from './ai/ideas';
import { templateScript, splitScenes, estimateSeconds, scriptText } from './ai/script';
import { parseJsonLoose } from './ai/llm';
import { timeStretch, speedAndPitch } from './audio/stretch';
import { findSilences } from './audio/wav';

const words = (text: string, start = 0, rate = 0.4) => text.split(' ').map((w, i) => ({ text: w, start: start + i * rate, end: start + i * rate + rate * 0.8 }));

describe('captions', () => {
  it('groups words and breaks on punctuation', () => {
    const g = groupWords(words('Hola a todos. Hoy vemos algo increíble y nuevo'), 3);
    expect(g[0].words.map((w) => w.text).join(' ')).toBe('Hola a todos.');
    expect(g.every((x) => x.words.length <= 3)).toBe(true);
  });
  it('writes valid SRT timestamps', () => {
    const srt = toSRT(groupWords(words('uno dos tres cuatro', 61.5), 2));
    expect(srt).toContain('00:01:01,500 --> ');
    expect(srt.split('\n\n').length).toBe(2);
  });
  it('spreads text over a time span', () => {
    const w = wordsFromText('una frase de prueba.', 2, 4);
    expect(w[0].start).toBe(2);
    expect(w[w.length - 1].end).toBeLessThanOrEqual(4);
  });
});

describe('project', () => {
  it('splits a clip keeping source continuity', () => {
    const p = newProject('t');
    const c = mediaClip('video', 'm', 1, 10, { offset: 5, speed: 2 });
    const tr = splitClip({ ...p.tracks[0], clips: [c] }, c.id, 4);
    expect(tr.clips).toHaveLength(2);
    expect(tr.clips[1].start).toBe(4);
    expect((tr.clips[1] as typeof c).offset).toBe(11);
    expect(tr.clips[0].duration + tr.clips[1].duration).toBe(10);
  });
  it('computes output sizes and duration', () => {
    expect(outputSize('9:16', 1080)).toEqual({ width: 1080, height: 1920 });
    expect(outputSize('16:9', 720)).toEqual({ width: 1280, height: 720 });
    const p = newProject('t'); p.tracks[0].clips.push(mediaClip('image', 'x', 2, 3));
    expect(projectDuration(p)).toBe(5);
  });
});

describe('highlights', () => {
  const text = 'Bienvenidos al programa. Hoy hablamos de cosas normales. Seguimos con más cosas normales del día. ' +
    '¿Sabías que nadie te cuenta el secreto más increíble? ¡Es una locura! Jajaja de verdad. ' +
    'Luego volvemos a temas tranquilos. Y terminamos sin mucho más que decir hoy.';
  const ws = words(text, 0, 0.45);
  it('splits sentences', () => { expect(toSentences(ws).length).toBeGreaterThan(5); });
  it('ranks the emotional hook segment first', () => {
    const h = findHighlights(ws, { count: 1, target: 8 });
    expect(h).toHaveLength(1);
    expect(h[0].text).toMatch(/secreto|locura/);
    expect(h[0].score).toBe(100);
  });
  it('picks non-overlapping clips', () => {
    const h = findHighlights(ws, { count: 3, target: 6 });
    for (let i = 1; i < h.length; i++) expect(h[i].start).toBeGreaterThanOrEqual(h[i - 1].end - 0.4);
  });
  it('removes silences and remaps words', () => {
    const w = [{ text: 'a', start: 0, end: 0.5 }, { text: 'b', start: 3, end: 3.5 }];
    const segs = removeSilences(w, 0, 4);
    expect(segs).toHaveLength(2);
    const r = remapWords(w, segs);
    expect(r[1].start).toBeLessThan(1.5);
  });
});

describe('text generation (templates)', () => {
  it('gives ideas for every category in both languages', () => {
    for (const c of CATEGORIES) for (const l of ['es', 'en'] as const) {
      const ideas = templateIdeas(c.id, l, 4, 1);
      expect(ideas).toHaveLength(4);
      expect(ideas[0].title.length).toBeGreaterThan(5);
    }
  });
  it('sizes scripts to the chosen length', () => {
    const s = templateScript('los pulpos', 'es', 30, undefined, undefined, 1);
    expect(estimateSeconds(scriptText(s))).toBeLessThan(40);
    expect(splitScenes(s).length).toBeGreaterThan(1);
  });
  it('parses JSON from chatty model output', () => {
    expect(parseJsonLoose<{ a: number }[]>('Claro! ```json\n[{"a":1},]\n``` listo')).toEqual([{ a: 1 }]);
  });
});

describe('audio dsp', () => {
  const sine = new Float32Array(22050).map((_, i) => Math.sin((2 * Math.PI * 220 * i) / 22050));
  it('time-stretches without changing length wrongly', () => {
    expect(timeStretch(sine, 2, 22050).length).toBe(11025);
    expect(speedAndPitch(sine, 22050, 1, 3).length).toBeGreaterThan(21000);
  });
  it('finds silences', () => {
    const env = new Float32Array([0.5, 0.5, 0, 0, 0, 0, 0, 0.5]);
    expect(findSilences(env, 0.1, 0.4)).toEqual([[0.2, 0.7000000000000001]]);
  });
});
