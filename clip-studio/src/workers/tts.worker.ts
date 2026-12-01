/// <reference lib="webworker" />
// Piper TTS (open source, MIT) running in the browser: espeak-ng phonemizer
// (WASM) + the voice's VITS model on ONNX Runtime Web.
import * as ort from 'onnxruntime-web/wasm';
// @ts-ignore vendored emscripten module
import { createPiperPhonemize } from '../vendor/piper_phonemize.js';

const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const VOICES_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main';
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
ort.env.wasm.numThreads = 1;

interface Req { id: number; voice: string; path: string; text: string; speaker: number; lengthScale: number; noiseScale: number; noiseW: number }

const sessions = new Map<string, Promise<{ session: ort.InferenceSession; config: any }>>();

async function cachedFetch(url: string, id: number): Promise<ArrayBuffer> {
  const cache = await caches.open('cs-piper-voices').catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar la voz (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    postMessage({ id, type: 'progress', loaded, total });
  }
  const blob = new Blob(chunks as BlobPart[]);
  await cache?.put(url, new Response(blob)).catch(() => {});
  return blob.arrayBuffer();
}

function load(voice: string, path: string, id: number) {
  if (!sessions.has(voice)) {
    const p = (async () => {
      const config = JSON.parse(new TextDecoder().decode(await cachedFetch(`${VOICES_BASE}/${path}.json`, id)));
      const model = await cachedFetch(`${VOICES_BASE}/${path}`, id);
      const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
      return { session, config };
    })();
    sessions.set(voice, p);
    p.catch(() => sessions.delete(voice));
  }
  return sessions.get(voice)!;
}

let phonemizer: Promise<any> | null = null;
let printer: (data: string) => void = () => {};
function getPhonemizer() {
  phonemizer ??= createPiperPhonemize({
    print: (data: string) => printer(data),
    printErr: (m: string) => console.warn(m),
    locateFile: (url: string) => (url.endsWith('.wasm') ? `${PIPER_WASM}.wasm` : url.endsWith('.data') ? `${PIPER_WASM}.data` : url),
  });
  return phonemizer!;
}

async function phonemize(text: string, espeakVoice: string, retry = true): Promise<number[][]> {
  const lines: number[][] = [];
  printer = (data) => { lines.push(JSON.parse(data).phoneme_ids); };
  // One JSON line per sentence keeps each model input short.
  const input = text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim()).map((s) => JSON.stringify({ text: s.trim() })).join('\n');
  try {
    const mod = await getPhonemizer();
    mod.callMain(['-l', espeakVoice, '--input', input, '--espeak_data', '/espeak-ng-data']);
  } catch (e) {
    phonemizer = null;
    if (retry) return phonemize(text, espeakVoice, false);
    throw e;
  }
  return lines;
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const r = ev.data;
  try {
    const { session, config } = await load(r.voice, r.path, r.id);
    postMessage({ id: r.id, type: 'status', status: 'running' });
    const sentences = await phonemize(r.text, config.espeak.voice);
    const rate = config.audio.sample_rate;
    const pause = new Float32Array(Math.round(rate * 0.22));
    const parts: Float32Array[] = [];
    const sentenceDurations: number[] = [];
    for (let i = 0; i < sentences.length; i++) {
      const ids = sentences[i];
      const feeds: Record<string, ort.Tensor> = {
        input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
        input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new ort.Tensor('float32', Float32Array.from([r.noiseScale, r.lengthScale, r.noiseW]), [3]),
      };
      if (config.num_speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(r.speaker)]), [1]);
      const out = await session.run(feeds);
      const pcm = out.output.data as Float32Array;
      parts.push(pcm, pause);
      sentenceDurations.push((pcm.length + pause.length) / rate);
      postMessage({ id: r.id, type: 'progress', loaded: i + 1, total: sentences.length, synth: true });
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const pcm = new Float32Array(total);
    let o = 0;
    for (const p of parts) { pcm.set(p, o); o += p.length; }
    postMessage({ id: r.id, type: 'done', pcm, rate, sentenceDurations }, [pcm.buffer]);
  } catch (e: any) {
    postMessage({ id: r.id, type: 'error', error: String(e?.message ?? e) });
  }
};
