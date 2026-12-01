import { rng, pick } from '../util';

// Original music composed by code, note by note, on the user's device.
// Nothing is sampled from existing songs, so the result can be used and
// published commercially (it belongs to whoever generates it).

export type Mood = 'motivation' | 'cinematic' | 'horror' | 'suspense' | 'sad' | 'happy' | 'epic' | 'electronic' | 'relax' | 'documentary';
export const MOODS: { id: Mood; es: string; en: string }[] = [
  { id: 'motivation', es: 'Motivación', en: 'Motivation' },
  { id: 'cinematic', es: 'Cinemática', en: 'Cinematic' },
  { id: 'horror', es: 'Terror', en: 'Horror' },
  { id: 'suspense', es: 'Suspenso', en: 'Suspense' },
  { id: 'sad', es: 'Triste', en: 'Sad' },
  { id: 'happy', es: 'Feliz', en: 'Happy' },
  { id: 'epic', es: 'Épica', en: 'Epic' },
  { id: 'electronic', es: 'Electrónica', en: 'Electronic' },
  { id: 'relax', es: 'Relajante', en: 'Relaxing' },
  { id: 'documentary', es: 'Documental', en: 'Documentary' },
];

export interface MusicOptions { mood: Mood; duration: number; intensity: number; seed: number; tempo?: number; style?: 'soft' | 'standard' | 'bold' }

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
};
type Drums = 'none' | 'four' | 'rock' | 'trap' | 'taiko' | 'soft' | 'pulse';
interface Recipe {
  bpm: [number, number]; scale: keyof typeof SCALES; root: [number, number];
  progs: number[][]; pad: boolean; arp: boolean; piano: boolean; bass: boolean; drone: boolean; bells: boolean; drums: Drums;
}
const RECIPES: Record<Mood, Recipe> = {
  motivation: { bpm: [110, 128], scale: 'major', root: [55, 60], progs: [[5, 3, 0, 4], [0, 4, 5, 3], [5, 4, 3, 4]], pad: true, arp: true, piano: true, bass: true, drone: false, bells: false, drums: 'rock' },
  cinematic: { bpm: [80, 96], scale: 'minor', root: [50, 55], progs: [[0, 5, 2, 6], [0, 3, 5, 4], [5, 3, 0, 6]], pad: true, arp: true, piano: true, bass: true, drone: true, bells: false, drums: 'soft' },
  horror: { bpm: [60, 72], scale: 'phrygian', root: [45, 50], progs: [[0, 1, 0, 6], [0, 0, 1, 1]], pad: false, arp: false, piano: false, bass: false, drone: true, bells: true, drums: 'none' },
  suspense: { bpm: [90, 104], scale: 'harmonic', root: [48, 52], progs: [[0, 0, 5, 4], [0, 1, 0, 4]], pad: true, arp: true, piano: false, bass: true, drone: true, bells: false, drums: 'pulse' },
  sad: { bpm: [66, 78], scale: 'minor', root: [52, 57], progs: [[0, 5, 2, 6], [0, 3, 6, 2], [5, 6, 0, 0]], pad: true, arp: false, piano: true, bass: true, drone: false, bells: false, drums: 'none' },
  happy: { bpm: [112, 126], scale: 'major', root: [60, 65], progs: [[0, 4, 5, 3], [0, 3, 4, 4], [0, 5, 3, 4]], pad: false, arp: true, piano: true, bass: true, drone: false, bells: true, drums: 'four' },
  epic: { bpm: [84, 100], scale: 'minor', root: [48, 52], progs: [[0, 5, 6, 4], [0, 6, 5, 6], [5, 6, 0, 0]], pad: true, arp: true, piano: false, bass: true, drone: true, bells: false, drums: 'taiko' },
  electronic: { bpm: [120, 128], scale: 'dorian', root: [50, 55], progs: [[0, 6, 5, 6], [0, 3, 4, 3]], pad: true, arp: true, piano: false, bass: true, drone: false, bells: false, drums: 'four' },
  relax: { bpm: [68, 80], scale: 'lydian', root: [55, 60], progs: [[0, 1, 0, 4], [0, 3, 1, 4]], pad: true, arp: true, piano: true, bass: false, drone: false, bells: true, drums: 'none' },
  documentary: { bpm: [86, 98], scale: 'major', root: [53, 58], progs: [[0, 5, 3, 4], [3, 4, 0, 5]], pad: true, arp: true, piano: true, bass: true, drone: false, bells: false, drums: 'soft' },
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function noiseBuffer(ctx: BaseAudioContext, sec: number) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * sec), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function reverb(ctx: BaseAudioContext, seconds: number, decay = 3) {
  const len = Math.ceil(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  return conv;
}

function env(g: GainNode, t: number, a: number, peak: number, d: number, s: number, rel: number, end: number) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.exponentialRampToValueAtTime(Math.max(0.0001, peak * s), t + a + d);
  p.setValueAtTime(Math.max(0.0001, peak * s), Math.max(t + a + d, end));
  p.exponentialRampToValueAtTime(0.0001, Math.max(t + a + d, end) + rel);
}

export async function composeMusic(o: MusicOptions, sampleRate = 44100): Promise<AudioBuffer> {
  const r = rng(o.seed);
  const R = RECIPES[o.mood];
  const style = o.style ?? 'standard';
  const intensity = Math.min(1, Math.max(0, o.intensity));
  const bpm = o.tempo ?? Math.round(R.bpm[0] + r() * (R.bpm[1] - R.bpm[0]));
  const beat = 60 / bpm, bar = beat * 4;
  const bars = Math.max(2, Math.ceil(o.duration / bar));
  const total = o.duration;
  const ctx = new OfflineAudioContext(2, Math.ceil((total + 0.05) * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const rev = reverb(ctx, R.drone || o.mood === 'relax' ? 4 : 2.2);
  const revGain = ctx.createGain(); revGain.gain.value = o.mood === 'horror' || o.mood === 'relax' ? 0.55 : 0.3;
  rev.connect(revGain).connect(master);
  const noise = noiseBuffer(ctx, 2);
  // Final fade out.
  master.gain.setValueAtTime(0.8, Math.max(0, total - Math.min(2.5, total * 0.15)));
  master.gain.linearRampToValueAtTime(0.0001, total);

  const scale = SCALES[R.scale];
  const root = Math.round(R.root[0] + r() * (R.root[1] - R.root[0]));
  const prog = pick(r, R.progs);
  const note = (deg: number, oct = 0) => root + scale[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct);
  const chordAt = (b: number) => { const d = prog[b % prog.length]; return [note(d), note(d + 2), note(d + 4)]; };

  const out = (gain: number, wet = 0.3) => {
    const g = ctx.createGain(); g.gain.value = gain;
    g.connect(master);
    const s = ctx.createGain(); s.gain.value = wet;
    g.connect(s).connect(rev);
    return g;
  };
  const padOut = out(0.16, 0.6), arpOut = out(0.1, 0.4), pianoOut = out(0.2, 0.35), bassOut = out(0.26, 0.05);
  const drumOut = out(0.5, 0.08), droneOut = out(0.2, 0.7), bellOut = out(0.08, 0.8);

  const level = (b: number) => {
    // Song shape: intro → build → full → outro. Returns 0..1 energy.
    const f = b / bars;
    if (bars <= 3) return 0.7;
    if (f < 0.15) return 0.25;
    if (f < 0.35) return 0.55;
    if (f > 0.88) return 0.45;
    return 1;
  };

  const synth = (dest: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, vel: number, a: number, d: number, s: number, rel: number, cutoff = 4000, detune = 0) => {
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq; osc.detune.value = detune;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    osc.connect(f).connect(g).connect(dest);
    env(g, t, a, vel, d, s, rel, t + dur);
    osc.start(t); osc.stop(t + dur + rel + 0.05);
  };
  const noiseHit = (dest: AudioNode, t: number, dur: number, vel: number, type: BiquadFilterType, freq: number, q = 1) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    src.connect(f).connect(g).connect(dest);
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.start(t, r() * 1.5); src.stop(t + dur + 0.02);
  };
  const kick = (t: number, vel: number) => {
    const o2 = ctx.createOscillator(); const g = ctx.createGain();
    o2.frequency.setValueAtTime(150, t); o2.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o2.connect(g).connect(drumOut); o2.start(t); o2.stop(t + 0.45);
  };
  const snare = (t: number, vel: number) => { noiseHit(drumOut, t, 0.18, vel * 0.6, 'bandpass', 1800, 0.8); synth(drumOut, 'triangle', 190, t, 0.02, vel * 0.4, 0.001, 0.08, 0.01, 0.05); };
  const hat = (t: number, vel: number) => noiseHit(drumOut, t, 0.05, vel * 0.25, 'highpass', 8000);
  const taiko = (t: number, vel: number) => {
    const o2 = ctx.createOscillator(); const g = ctx.createGain();
    o2.frequency.setValueAtTime(90, t); o2.frequency.exponentialRampToValueAtTime(50, t + 0.5);
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o2.connect(g).connect(drumOut); o2.start(t); o2.stop(t + 1.2);
    noiseHit(drumOut, t, 0.25, vel * 0.35, 'lowpass', 600);
  };

  const styleVel = style === 'soft' ? 0.7 : style === 'bold' ? 1.2 : 1;
  const melodyNotes: number[] = [];
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    if (t0 >= total) break;
    const L = level(b) * (0.55 + 0.45 * intensity);
    const chord = chordAt(b);
    if (R.pad) for (const n of chord) for (const dt of [-8, 8]) synth(padOut, 'sawtooth', mtof(n), t0, bar, 0.22 * L * styleVel, bar * 0.3, 0.5, 0.8, 1.2, 900 + 1500 * L, dt);
    if (R.drone && b % 2 === 0) synth(droneOut, o.mood === 'horror' ? 'sawtooth' : 'sine', mtof(note(0, -1)), t0, bar * 2, 0.4 * Math.max(0.5, L), 2, 1, 0.9, 2, o.mood === 'horror' ? 300 : 800);
    if (R.bass && L > 0.3) {
      const bn = mtof(chord[0] - 12);
      const steps = intensity > 0.6 ? 8 : 4;
      for (let s = 0; s < steps; s++) synth(bassOut, 'sawtooth', bn, t0 + (s * bar) / steps, bar / steps * 0.9, 0.5 * styleVel, 0.005, 0.15, 0.6, 0.05, 260 + 300 * L);
    }
    if (R.piano) {
      // Broken chord + a simple melody that follows the harmony.
      for (let s = 0; s < 4; s++) {
        const n = chord[s % 3] + (s === 3 ? 12 : 0);
        synth(pianoOut, 'triangle', mtof(n), t0 + s * beat, beat, 0.35 * Math.max(0.5, L), 0.005, 0.6, 0.15, 0.6, 3000);
      }
      if (L > 0.5) {
        for (let s = 0; s < 4; s++) {
          if (r() < 0.3) continue;
          const deg = prog[b % prog.length] + pick(r, [0, 2, 4, 7, 4, 2]);
          const m = note(deg, 1);
          melodyNotes.push(m);
          synth(pianoOut, 'sine', mtof(m), t0 + s * beat + (r() < 0.25 ? beat / 2 : 0), beat * 0.9, 0.3 * L, 0.01, 0.4, 0.3, 0.4, 5000);
        }
      }
    }
    if (R.arp && L > 0.4) {
      const div = intensity > 0.5 ? 16 : 8;
      const pat = [0, 1, 2, 1, 0, 2, 1, 2];
      for (let s = 0; s < div; s++) {
        const n = chord[pat[s % pat.length]] + 12;
        synth(arpOut, o.mood === 'electronic' ? 'square' : 'triangle', mtof(n), t0 + (s * bar) / div, (bar / div) * 0.6, 0.3 * L, 0.003, 0.12, 0.2, 0.1, 1800 + 2500 * L);
      }
    }
    if (R.bells && r() < 0.6) {
      const m = note(prog[b % prog.length] + pick(r, [0, 4, 7]), o.mood === 'horror' ? 1 : 2);
      const ratio = o.mood === 'horror' ? 1.41 : 2;
      const tt = t0 + Math.floor(r() * 4) * beat;
      synth(bellOut, 'sine', mtof(m), tt, 0.05, 0.6, 0.002, 2.5, 0.01, 1.5, 8000);
      synth(bellOut, 'sine', mtof(m) * ratio, tt, 0.05, 0.25, 0.002, 1.5, 0.01, 1, 8000);
    }
    // Drums
    const dl = L * styleVel;
    if (L > 0.35) {
      for (let s = 0; s < 16; s++) {
        const t = t0 + s * (bar / 16);
        switch (R.drums) {
          case 'four': if (s % 4 === 0) kick(t, 0.9 * dl); if (s % 8 === 4) snare(t, 0.7 * dl); if (s % 2 === 1 || intensity > 0.7) hat(t, (s % 4 === 2 ? 0.9 : 0.5) * dl); break;
          case 'rock': if (s === 0 || s === 6 || s === 10) kick(t, 0.9 * dl); if (s === 4 || s === 12) snare(t, 0.8 * dl); if (s % 2 === 0) hat(t, 0.6 * dl); break;
          case 'trap': if (s === 0 || s === 7 || s === 11) kick(t, dl); if (s === 8) snare(t, dl); hat(t, 0.4 * dl); break;
          case 'taiko': if (s === 0 || s === 3 || s === 8 || (intensity > 0.6 && s === 11) || (intensity > 0.8 && s === 14)) taiko(t, 0.9 * dl); if (s % 4 === 2 && L > 0.8) snare(t, 0.4 * dl); break;
          case 'soft': if (s === 0 || s === 10) kick(t, 0.5 * dl); if (s === 8) noiseHit(drumOut, t, 0.1, 0.15 * dl, 'bandpass', 2500); if (s % 4 === 2) hat(t, 0.3 * dl); break;
          case 'pulse': if (s % 4 === 0) kick(t, 0.6 * dl); if (s % 2 === 0) hat(t, 0.3 * dl); break;
        }
      }
    }
    // Riser into the full section.
    if (bars > 4 && Math.floor(bars * 0.35) === b + 1 && R.drums !== 'none') {
      const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(300, t0); f.frequency.exponentialRampToValueAtTime(6000, t0 + bar);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.12 * intensity + 0.02, t0 + bar);
      src.connect(f).connect(g).connect(master); src.start(t0); src.stop(t0 + bar);
    }
  }
  return ctx.startRendering();
}
