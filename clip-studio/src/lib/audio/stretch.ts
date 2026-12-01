/**
 * WSOLA time stretch: changes speed without changing pitch.
 * rate > 1 = faster. Combined with resampling it also shifts pitch.
 */
export function timeStretch(input: Float32Array, rate: number, sampleRate: number): Float32Array {
  if (Math.abs(rate - 1) < 0.01) return input.slice();
  const frame = Math.round(sampleRate * 0.03);
  const hopOut = Math.floor(frame / 2);
  const hopIn = hopOut * rate;
  const tol = Math.round(sampleRate * 0.008);
  const outLen = Math.floor(input.length / rate) + frame;
  const out = new Float32Array(outLen);
  const norm = new Float32Array(outLen);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1));
  let prevEnd = 0; // where the natural continuation of the last frame starts in the input
  for (let k = 0, outPos = 0; outPos + frame < outLen; k++, outPos += hopOut) {
    const target = Math.round(k * hopIn);
    if (target + frame + tol >= input.length) break;
    // Pick the offset near target that best continues the previous frame.
    let best = target, bestScore = -Infinity;
    if (k > 0) {
      for (let d = -tol; d <= tol; d += 2) {
        const pos = target + d;
        if (pos < 0) continue;
        let s = 0;
        for (let i = 0; i < hopOut; i += 4) s += input[pos + i] * input[prevEnd + i];
        if (s > bestScore) { bestScore = s; best = pos; }
      }
    }
    for (let i = 0; i < frame; i++) { out[outPos + i] += input[best + i] * win[i]; norm[outPos + i] += win[i]; }
    prevEnd = best + hopOut;
  }
  const len = Math.floor(input.length / rate);
  const res = new Float32Array(len);
  for (let i = 0; i < len; i++) res[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0;
  return res;
}

/** Linear-interpolation resample (factor > 1 shortens and raises pitch). */
export function resample(input: Float32Array, factor: number): Float32Array {
  const len = Math.floor(input.length / factor);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = i * factor, i0 = Math.floor(x), f = x - i0;
    out[i] = (input[i0] ?? 0) * (1 - f) + (input[i0 + 1] ?? 0) * f;
  }
  return out;
}

/** Speed (tempo) and pitch in semitones, independently. */
export function speedAndPitch(input: Float32Array, sampleRate: number, speed: number, semitones: number): Float32Array {
  const pf = Math.pow(2, semitones / 12);
  // Resampling by pf raises pitch and speeds up by pf; stretch compensates to reach `speed`.
  const shifted = pf !== 1 ? resample(input, pf) : input;
  return timeStretch(shifted, speed / pf, sampleRate);
}
