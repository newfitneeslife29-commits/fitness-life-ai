// Sound effects synthesised from scratch (no samples): free to use anywhere.

export type SfxId = 'explosion' | 'punch' | 'whoosh' | 'riser' | 'impact' | 'glitch' | 'rain' | 'wind' | 'thunder' | 'birds' | 'heartbeat' | 'drone' | 'pop' | 'ding' | 'swoosh' | 'fire' | 'ocean' | 'clock';

export const SFX: { id: SfxId; es: string; en: string; group: 'impact' | 'transition' | 'ambient' | 'suspense' | 'nature' | 'cinematic'; dur: number }[] = [
  { id: 'explosion', es: 'Explosión', en: 'Explosion', group: 'impact', dur: 3 },
  { id: 'punch', es: 'Golpe', en: 'Punch', group: 'impact', dur: 0.6 },
  { id: 'impact', es: 'Impacto cinemático', en: 'Cinematic impact', group: 'cinematic', dur: 3.5 },
  { id: 'whoosh', es: 'Whoosh', en: 'Whoosh', group: 'transition', dur: 1 },
  { id: 'swoosh', es: 'Swoosh rápido', en: 'Fast swoosh', group: 'transition', dur: 0.5 },
  { id: 'riser', es: 'Riser (subida)', en: 'Riser', group: 'cinematic', dur: 4 },
  { id: 'glitch', es: 'Glitch', en: 'Glitch', group: 'transition', dur: 0.8 },
  { id: 'pop', es: 'Pop', en: 'Pop', group: 'transition', dur: 0.3 },
  { id: 'ding', es: 'Ding', en: 'Ding', group: 'transition', dur: 1.5 },
  { id: 'heartbeat', es: 'Latido', en: 'Heartbeat', group: 'suspense', dur: 4 },
  { id: 'drone', es: 'Drone de suspenso', en: 'Suspense drone', group: 'suspense', dur: 8 },
  { id: 'clock', es: 'Reloj', en: 'Clock ticking', group: 'suspense', dur: 4 },
  { id: 'thunder', es: 'Trueno', en: 'Thunder', group: 'nature', dur: 5 },
  { id: 'rain', es: 'Lluvia', en: 'Rain', group: 'ambient', dur: 10 },
  { id: 'wind', es: 'Viento', en: 'Wind', group: 'ambient', dur: 10 },
  { id: 'ocean', es: 'Olas del mar', en: 'Ocean waves', group: 'nature', dur: 12 },
  { id: 'fire', es: 'Fuego', en: 'Fire crackle', group: 'ambient', dur: 8 },
  { id: 'birds', es: 'Pájaros', en: 'Birds', group: 'nature', dur: 8 },
];

export async function makeSfx(id: SfxId, opts: { duration?: number; intensity?: number; pitch?: number } = {}, sampleRate = 44100): Promise<AudioBuffer> {
  const def = SFX.find((s) => s.id === id)!;
  const dur = opts.duration ?? def.dur;
  const k = opts.intensity ?? 0.8;
  const pitch = opts.pitch ?? 1;
  const ctx = new OfflineAudioContext(2, Math.ceil(sampleRate * dur), sampleRate);
  const out = ctx.createGain(); out.gain.value = 0.9;
  out.connect(ctx.destination);
  const nb = ctx.createBuffer(1, sampleRate * 2, sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const brown = ctx.createBuffer(1, sampleRate * 2, sampleRate);
  { const d = brown.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } }

  const noise = (t: number, d: number, type: BiquadFilterType, f0: number, f1: number, g0: number, g1 = 0.0001, q = 1, buf = nb, loop = true) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0 * pitch, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * pitch), t + d);
    const g = ctx.createGain(); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, g1), t + d);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + d + 0.02);
    return g;
  };
  const tone = (t: number, d: number, type: OscillatorType, f0: number, f1: number, g0: number, a = 0.005) => {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0 * pitch, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1 * pitch), t + d);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(g0, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.02);
  };

  switch (id) {
    case 'explosion':
      tone(0, 1.5, 'sine', 120, 30, 0.9 * k);
      noise(0, dur, 'lowpass', 3000, 80, 1.0 * k, 0.0001, 0.7, brown);
      noise(0, 0.6, 'lowpass', 6000, 400, 0.8 * k);
      for (let i = 0; i < 12; i++) noise(0.2 + Math.random() * 1.5, 0.08, 'bandpass', 2000 + Math.random() * 3000, 800, 0.2 * k * Math.random(), 0.0001, 2);
      break;
    case 'punch':
      tone(0, 0.25, 'sine', 180, 50, 1 * k, 0.002);
      noise(0, 0.12, 'lowpass', 4000, 300, 0.7 * k);
      noise(0, 0.04, 'highpass', 3000, 3000, 0.4 * k);
      break;
    case 'impact':
      tone(0, 3, 'sine', 70, 28, 1 * k);
      tone(0, 0.6, 'triangle', 200, 60, 0.5 * k);
      noise(0, 2.5, 'lowpass', 1500, 60, 0.8 * k, 0.0001, 0.7, brown);
      noise(0, 3.2, 'bandpass', 900, 200, 0.15 * k, 0.0001, 8); // metallic ring
      break;
    case 'whoosh': {
      const g = noise(0, dur, 'bandpass', 300, 300, 0.0001, 0.0001, 3);
      const f = g; f.gain.cancelScheduledValues(0); f.gain.setValueAtTime(0.0001, 0); f.gain.exponentialRampToValueAtTime(0.9 * k, dur * 0.55); f.gain.exponentialRampToValueAtTime(0.0001, dur);
      noise(0, dur * 0.55, 'bandpass', 250, 2500, 0.3 * k, 0.5 * k, 2);
      break;
    }
    case 'swoosh':
      noise(0, dur, 'bandpass', 4000, 600, 0.8 * k, 0.0001, 2);
      break;
    case 'riser': {
      const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
      f.frequency.setValueAtTime(200, 0); f.frequency.exponentialRampToValueAtTime(8000, dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.7 * k, dur * 0.97); g.gain.linearRampToValueAtTime(0, dur);
      s.connect(f).connect(g).connect(out); s.start(); s.stop(dur);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110 * pitch, 0); o.frequency.exponentialRampToValueAtTime(880 * pitch, dur);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, 0); og.gain.exponentialRampToValueAtTime(0.12 * k, dur * 0.97); og.gain.linearRampToValueAtTime(0, dur);
      o.connect(og).connect(out); o.start(); o.stop(dur);
      break;
    }
    case 'glitch':
      for (let t = 0; t < dur - 0.05; t += 0.04 + Math.random() * 0.05) {
        if (Math.random() < 0.6) tone(t, 0.04, 'square', 200 + Math.random() * 2000, 100 + Math.random() * 3000, 0.25 * k, 0.001);
        else noise(t, 0.03, 'highpass', 2000, 2000, 0.4 * k);
      }
      break;
    case 'pop': tone(0, 0.12, 'sine', 900, 300, 0.8 * k, 0.001); break;
    case 'ding': tone(0, dur, 'sine', 1320, 1318, 0.5 * k, 0.002); tone(0, dur * 0.7, 'sine', 2640, 2638, 0.15 * k, 0.002); break;
    case 'heartbeat':
      for (let t = 0.1; t < dur - 0.4; t += 0.85) { tone(t, 0.18, 'sine', 70, 40, 0.9 * k); tone(t + 0.25, 0.16, 'sine', 60, 38, 0.6 * k); }
      break;
    case 'drone': {
      for (const [f, gv] of [[55, 0.3], [55 * 1.5, 0.12], [58, 0.2]] as const) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * pitch;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.15; const lg = ctx.createGain(); lg.gain.value = 250;
        lfo.connect(lg).connect(lp.frequency);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(gv * k, 2); g.gain.setValueAtTime(gv * k, dur - 1.5); g.gain.linearRampToValueAtTime(0.0001, dur);
        o.connect(lp).connect(g).connect(out); o.start(); lfo.start(); o.stop(dur); lfo.stop(dur);
      }
      break;
    }
    case 'clock':
      for (let t = 0; t < dur - 0.1; t += 0.5) noise(t, 0.03, 'bandpass', t % 1 === 0 ? 3500 : 2800, 3000, 0.6 * k, 0.0001, 6);
      break;
    case 'thunder':
      noise(0, 0.25, 'highpass', 2000, 800, 0.7 * k);
      noise(0.05, dur - 0.1, 'lowpass', 900, 60, 1 * k, 0.0001, 0.5, brown);
      for (let i = 0; i < 5; i++) noise(0.3 + Math.random() * 2, 1.5, 'lowpass', 400, 60, 0.6 * k * Math.random(), 0.0001, 0.5, brown);
      break;
    case 'rain': case 'wind': case 'ocean': case 'fire': {
      const s = ctx.createBufferSource(); s.buffer = id === 'rain' || id === 'fire' ? nb : brown; s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = id === 'rain' ? 'highpass' : id === 'fire' ? 'bandpass' : 'lowpass';
      f.frequency.value = (id === 'rain' ? 1500 : id === 'wind' ? 700 : id === 'fire' ? 900 : 500) * pitch;
      const g = ctx.createGain();
      const base = (id === 'rain' ? 0.25 : id === 'fire' ? 0.12 : 0.5) * k;
      g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(base, 1); g.gain.setValueAtTime(base, dur - 1); g.gain.linearRampToValueAtTime(0.0001, dur);
      if (id === 'wind' || id === 'ocean') {
        const lfo = ctx.createOscillator(); lfo.frequency.value = id === 'ocean' ? 0.12 : 0.25;
        const lg = ctx.createGain(); lg.gain.value = id === 'ocean' ? 450 : 400; lfo.connect(lg).connect(f.frequency);
        const lfo2 = ctx.createOscillator(); lfo2.frequency.value = id === 'ocean' ? 0.12 : 0.17;
        const lg2 = ctx.createGain(); lg2.gain.value = base * 0.6; lfo2.connect(lg2).connect(g.gain);
        lfo.start(); lfo2.start(); lfo.stop(dur); lfo2.stop(dur);
      }
      s.connect(f).connect(g).connect(out); s.start(); s.stop(dur);
      if (id === 'fire') for (let t = 0.3; t < dur - 0.5; t += Math.random() * 0.25) noise(t, 0.02, 'highpass', 2500, 2500, 0.5 * k * Math.random(), 0.0001);
      if (id === 'rain') for (let t = 0.2; t < dur - 0.5; t += Math.random() * 0.06) noise(t, 0.015, 'bandpass', 3000 + Math.random() * 4000, 3000, 0.08 * k * Math.random(), 0.0001, 3);
      break;
    }
    case 'birds':
      for (let t = 0.2; t < dur - 0.6; t += 0.3 + Math.random() * 1.2) {
        const base = 2500 + Math.random() * 2000;
        const n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) tone(t + i * 0.09, 0.07, 'sine', base * 1.3, base * 0.8, 0.25 * k, 0.005);
      }
      break;
  }
  return ctx.startRendering();
}
