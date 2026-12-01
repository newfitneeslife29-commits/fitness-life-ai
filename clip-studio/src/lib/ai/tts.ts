import { speedAndPitch } from '../audio/stretch';
import { encodeWav } from '../audio/wav';
import type { Lang } from '../i18n';

// Piper voices (https://github.com/rhasspy/piper), downloaded once from the
// official rhasspy/piper-voices repository and cached in the browser.
export interface Voice { id: string; path: string; speaker: number; name: string; gender: 'f' | 'm'; accent: string; lang: Lang; sizeMb: number }
const v = (id: string, lang: Lang, gender: 'f' | 'm', accent: string, name: string, sizeMb: number, speaker = 0, file = id): Voice => {
  const [code, voice, quality] = file.split('-');
  return { id, path: `${code.split('_')[0]}/${code}/${voice}/${quality}/${file}.onnx`, speaker, name, gender, accent, lang, sizeMb };
};
export const VOICES: Voice[] = [
  v('es_MX-claude-high', 'es', 'f', 'Español latino (México)', 'Claude', 63),
  v('es_MX-ald-medium', 'es', 'm', 'Español latino (México)', 'Ald', 63),
  v('es_AR-daniela-high', 'es', 'f', 'Español latino (Argentina)', 'Daniela', 114),
  v('es_ES-sharvard-f', 'es', 'f', 'Español de España', 'Sharvard F', 77, 1, 'es_ES-sharvard-medium'),
  v('es_ES-davefx-medium', 'es', 'm', 'Español de España', 'Davefx', 63),
  v('es_ES-sharvard-m', 'es', 'm', 'Español de España', 'Sharvard M', 77, 0, 'es_ES-sharvard-medium'),
  v('en_US-amy-medium', 'en', 'f', 'English (US)', 'Amy', 63),
  v('en_US-lessac-high', 'en', 'f', 'English (US)', 'Lessac', 114),
  v('en_US-ryan-high', 'en', 'm', 'English (US)', 'Ryan', 116),
  v('en_US-joe-medium', 'en', 'm', 'English (US)', 'Joe', 63),
  v('en_GB-alba-medium', 'en', 'f', 'English (UK)', 'Alba', 63),
  v('en_GB-alan-medium', 'en', 'm', 'English (UK)', 'Alan', 63),
];

export type Emotion = 'neutral' | 'happy' | 'sad' | 'excited' | 'calm' | 'serious' | 'mystery';
export const EMOTIONS: { id: Emotion; es: string; en: string; speed: number; pitch: number; noise: number; noiseW: number; gain: number }[] = [
  { id: 'neutral', es: 'Neutral', en: 'Neutral', speed: 1, pitch: 0, noise: 0.667, noiseW: 0.8, gain: 1 },
  { id: 'happy', es: 'Alegre', en: 'Happy', speed: 1.08, pitch: 1.2, noise: 0.8, noiseW: 0.9, gain: 1.05 },
  { id: 'excited', es: 'Emocionado', en: 'Excited', speed: 1.15, pitch: 2, noise: 0.85, noiseW: 1, gain: 1.1 },
  { id: 'sad', es: 'Triste', en: 'Sad', speed: 0.88, pitch: -1.5, noise: 0.5, noiseW: 0.6, gain: 0.85 },
  { id: 'calm', es: 'Calmado', en: 'Calm', speed: 0.92, pitch: -0.5, noise: 0.45, noiseW: 0.6, gain: 0.9 },
  { id: 'serious', es: 'Serio', en: 'Serious', speed: 0.96, pitch: -1.8, noise: 0.5, noiseW: 0.7, gain: 1 },
  { id: 'mystery', es: 'Misterioso', en: 'Mysterious', speed: 0.85, pitch: -2.5, noise: 0.6, noiseW: 0.7, gain: 0.9 },
];

export interface TtsOptions { voiceId: string; speed: number; pitch: number; emotion: Emotion; onProgress?: (p: { loaded: number; total: number; stage: 'download' | 'synth' }) => void }
export interface TtsResult { blob: Blob; duration: number; sentenceDurations: number[] }

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: TtsOptions['onProgress'] }>();
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../../workers/tts.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const m = e.data; const p = pending.get(m.id);
      if (!p) return;
      if (m.type === 'progress') p.onProgress?.({ loaded: m.loaded, total: m.total, stage: m.synth ? 'synth' : 'download' });
      else if (m.type === 'done') { pending.delete(m.id); p.resolve(m); }
      else if (m.type === 'error') { pending.delete(m.id); p.reject(new Error(m.error)); }
    };
  }
  return worker;
}

export async function synthesize(text: string, o: TtsOptions): Promise<TtsResult> {
  const voice = VOICES.find((x) => x.id === o.voiceId) ?? VOICES[0];
  const emo = EMOTIONS.find((e) => e.id === o.emotion) ?? EMOTIONS[0];
  const speed = o.speed * emo.speed;
  const id = ++seq;
  const res = await new Promise<{ pcm: Float32Array; rate: number; sentenceDurations: number[] }>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress: o.onProgress });
    getWorker().postMessage({
      id, voice: voice.id, path: voice.path, speaker: voice.speaker, text: text.replace(/\s+/g, ' ').trim(),
      // Piper's own length scale changes speed naturally (no artefacts).
      lengthScale: 1 / speed, noiseScale: emo.noise, noiseW: emo.noiseW,
    });
  });
  let pcm = res.pcm;
  const semis = o.pitch + emo.pitch;
  if (Math.abs(semis) > 0.05) pcm = speedAndPitch(pcm, res.rate, 1, semis);
  if (emo.gain !== 1) for (let i = 0; i < pcm.length; i++) pcm[i] *= emo.gain;
  // Normalise peaks to -1 dBFS.
  let peak = 0; for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0) { const k = 0.89 / peak; for (let i = 0; i < pcm.length; i++) pcm[i] *= k; }
  const scale = pcm.length / res.pcm.length || 1;
  return { blob: encodeWav([pcm], res.rate), duration: pcm.length / res.rate, sentenceDurations: res.sentenceDurations.map((d) => d * scale) };
}

export const voicesFor = (lang: Lang) => VOICES.filter((x) => x.lang === lang);
