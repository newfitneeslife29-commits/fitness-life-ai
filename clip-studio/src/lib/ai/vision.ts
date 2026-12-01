import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';
import type { FocusKey } from '../project';
import { MODELS, runAi, type AiProgress } from './worker';

// --- Face tracking (MediaPipe Tasks, Apache-2.0, runs locally) ---
let detectorP: Promise<any> | null = null;
async function faceDetector() {
  detectorP ??= (async () => {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm');
    return FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite' },
      runningMode: 'IMAGE', minDetectionConfidence: 0.45,
    });
  })();
  detectorP.catch(() => { detectorP = null; });
  return detectorP;
}

/**
 * Samples the video every `step` seconds and returns where the main face is,
 * smoothed so the virtual camera moves calmly (like a camera operator).
 */
export async function trackFaces(blob: Blob, start: number, end: number, step = 0.33, onProgress?: (p: number) => void): Promise<FocusKey[]> {
  const det = await faceDetector();
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) return [];
  const sink = new CanvasSink(track, { width: 320, poolSize: 2 });
  const times: number[] = [];
  for (let t = start; t < end; t += step) times.push(t);
  const raw: (FocusKey | null)[] = [];
  let i = 0;
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    const t = times[i++];
    onProgress?.(i / times.length);
    if (!wc) { raw.push(null); continue; }
    const c = wc.canvas as HTMLCanvasElement | OffscreenCanvas;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(c);
      const res = det.detect(bitmap);
      const faces = (res.detections ?? []).map((d: any) => d.boundingBox).filter(Boolean);
      if (!faces.length) { raw.push(null); continue; }
      // Biggest face = probably the speaker.
      const f = faces.sort((a: any, b: any) => b.width * b.height - a.width * a.height)[0];
      raw.push({ t, x: (f.originX + f.width / 2) / c.width, y: (f.originY + f.height / 2) / c.height });
    } catch { raw.push(null); } finally { bitmap?.close(); }
  }
  // Fill gaps with the last known position, then smooth with a dead zone.
  const keys: FocusKey[] = [];
  let last = { x: 0.5, y: 0.45 };
  const firstHit = raw.find(Boolean);
  if (firstHit) last = { x: firstHit.x, y: firstHit.y };
  let cam = { ...last };
  raw.forEach((k, j) => {
    if (k) last = { x: k.x, y: k.y };
    const dx = last.x - cam.x, dy = last.y - cam.y;
    if (Math.abs(dx) > 0.04) cam.x += dx * 0.35;
    if (Math.abs(dy) > 0.06) cam.y += dy * 0.25;
    keys.push({ t: times[j], x: cam.x, y: Math.min(0.6, Math.max(0.3, cam.y)) });
  });
  return keys;
}

// --- Background removal and depth (Transformers.js) ---
export interface RawImg { width: number; height: number; channels: number; data: Uint8Array | Uint8ClampedArray }

export async function removeBackground(img: Blob, onProgress?: (p: AiProgress) => void): Promise<Blob> {
  const url = URL.createObjectURL(img);
  try {
    const out = await runAi<RawImg>('background-removal', MODELS.bgRemoval, url, {}, { onProgress });
    return rawToPng(out);
  } finally { URL.revokeObjectURL(url); }
}

export async function estimateDepth(img: Blob, onProgress?: (p: AiProgress) => void): Promise<RawImg> {
  const url = URL.createObjectURL(img);
  try { return await runAi<RawImg>('depth-estimation', MODELS.depth, url, {}, { onProgress }); } finally { URL.revokeObjectURL(url); }
}

export async function rawToPng(r: RawImg): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = r.width; c.height = r.height;
  const ctx = c.getContext('2d')!;
  const id = ctx.createImageData(r.width, r.height);
  for (let i = 0, j = 0; i < r.width * r.height; i++, j += r.channels) {
    id.data[i * 4] = r.data[j];
    id.data[i * 4 + 1] = r.channels > 1 ? r.data[j + 1] : r.data[j];
    id.data[i * 4 + 2] = r.channels > 2 ? r.data[j + 2] : r.data[j];
    id.data[i * 4 + 3] = r.channels === 4 ? r.data[j + 3] : 255;
  }
  ctx.putImageData(id, 0, 0);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}
