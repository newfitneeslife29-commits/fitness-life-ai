import type { Word } from '../project';
import { decodeToMono } from '../audio/wav';
import { MODELS, runAi, type AiProgress } from './worker';

export type WhisperSize = keyof typeof MODELS.whisper;

/** Speech → words with timestamps, using Whisper on the device. */
export async function transcribe(blob: Blob, opts: { size?: WhisperSize; language?: 'es' | 'en' | 'auto'; onProgress?: (p: AiProgress) => void } = {}): Promise<{ words: Word[]; text: string; samples: Float32Array }> {
  const samples = await decodeToMono(blob, 16000);
  const res = await runAi<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>(
    'automatic-speech-recognition',
    MODELS.whisper[opts.size ?? 'base'],
    samples.slice(),
    {
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5,
      ...(opts.language && opts.language !== 'auto' ? { language: opts.language === 'es' ? 'spanish' : 'english', task: 'transcribe' } : {}),
    },
    { onProgress: opts.onProgress },
  );
  const words: Word[] = [];
  for (const c of res.chunks ?? []) {
    const text = c.text.trim();
    if (!text) continue;
    const start = c.timestamp[0] ?? 0;
    const end = c.timestamp[1] ?? start + 0.3;
    // Whisper sometimes splits punctuation into its own token: glue it back.
    if (/^[,.!?;:…]+$/.test(text) && words.length) { words[words.length - 1].text += text; words[words.length - 1].end = end; continue; }
    words.push({ text, start, end: Math.max(end, start + 0.05) });
  }
  return { words, text: res.text?.trim() ?? words.map((w) => w.text).join(' '), samples };
}

/** Translates caption words line by line, keeping each line's timing. */
export async function translateWords(words: Word[], from: 'es' | 'en', to: 'es' | 'en', groups: { start: number; end: number; words: Word[] }[], onProgress?: (p: AiProgress) => void): Promise<Word[]> {
  const texts = groups.map((g) => g.words.map((w) => w.text).join(' '));
  const out = await runAi<{ translation_text: string }[]>('translation', MODELS.translate(from, to), texts, {}, { onProgress });
  const res: Word[] = [];
  groups.forEach((g, i) => {
    const tr = (Array.isArray(out) ? out[i]?.translation_text : '') || texts[i];
    const tokens = tr.split(/\s+/).filter(Boolean);
    const span = g.end - g.start;
    tokens.forEach((tok, j) => res.push({ text: tok, start: g.start + (span * j) / tokens.length, end: g.start + (span * (j + 1)) / tokens.length }));
  });
  return words.length ? res : [];
}
