/** 16-bit PCM WAV from channel data. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const n = channels[0].length, ch = channels.length;
  const buf = new ArrayBuffer(44 + n * ch * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, channels[c][i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export const audioBufferToWav = (b: AudioBuffer) =>
  encodeWav(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate);

/** Decodes any audio blob and returns mono samples at the given rate (Whisper wants 16 kHz). */
export async function decodeToMono(blob: Blob, rate = 16000): Promise<Float32Array> {
  const ac = new OfflineAudioContext(1, 1, rate);
  const decoded = await ac.decodeAudioData(await blob.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0);
}

/** RMS energy per window, for silence and excitement detection. */
export function rmsEnvelope(samples: Float32Array, rate: number, win = 0.1): Float32Array {
  const size = Math.max(1, Math.round(rate * win));
  const out = new Float32Array(Math.ceil(samples.length / size));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) s += samples[j] * samples[j];
    out[i] = Math.sqrt(s / Math.max(1, end - i * size));
  }
  return out;
}

/** Silent spans [start, end] in seconds, longer than minDur. */
export function findSilences(env: Float32Array, win: number, minDur = 0.5, thresholdRatio = 0.12): [number, number][] {
  const sorted = Array.from(env).sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const thr = Math.max(0.004, loud * thresholdRatio);
  const out: [number, number][] = [];
  let s = -1;
  for (let i = 0; i <= env.length; i++) {
    const quiet = i < env.length && env[i] < thr;
    if (quiet && s < 0) s = i;
    if (!quiet && s >= 0) { if ((i - s) * win >= minDur) out.push([s * win, i * win]); s = -1; }
  }
  return out;
}
