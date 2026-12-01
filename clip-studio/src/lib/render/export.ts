import {
  AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, ALL_FORMATS, Mp4OutputFormat, Output,
  QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, canEncodeAudio, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  type WrappedCanvas,
} from 'mediabunny';
import type { MediaClip, Project } from '../project';
import { clipEnd, outputSize, projectDuration } from '../project';
import { getMediaBlob } from '../db';
import { renderFrame, sourceTime, type Visual } from './draw';
import { mixProjectAudio } from './audio';

export type Quality = 'low' | 'medium' | 'high';
export interface ExportOptions {
  resolution: 720 | 1080 | 2160;
  quality: Quality;
  fps?: number;
  onProgress?: (p: number, stage: string) => void;
  signal?: AbortSignal;
}

export function supportsExport(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
}

let aacRegistered = false;
async function ensureAac() {
  if (aacRegistered) return;
  aacRegistered = true;
  if (!(await canEncodeAudio('aac'))) {
    // Pure-WASM AAC encoder for browsers without a native one (MIT, runs locally).
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
}

const imageCache = new Map<string, Promise<ImageBitmap | null>>();
function bitmap(mediaId: string) {
  if (!imageCache.has(mediaId)) {
    imageCache.set(mediaId, (async () => {
      const b = await getMediaBlob(mediaId);
      if (!b) return null;
      try { return await createImageBitmap(b); } catch { return null; }
    })());
  }
  return imageCache.get(mediaId)!;
}

/** Sequential frame reader for one video clip, given every timestamp the export will ask for. */
class ClipFrames {
  private iter: AsyncGenerator<WrappedCanvas | null> | null = null;
  private last: Visual | null = null;
  private done = false;
  constructor(private clip: MediaClip, private stamps: number[], private maxW: number, private maxH: number) {}
  async init() {
    const blob = await getMediaBlob(this.clip.mediaId);
    if (!blob) return;
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return;
    // Decode at about the output size (never upscale): faster and less memory.
    const s = Math.min(1, Math.max(this.maxW / track.displayWidth, this.maxH / track.displayHeight) * 1.05);
    const sink = new CanvasSink(track, { width: Math.round(track.displayWidth * s), poolSize: 4 });
    this.iter = sink.canvasesAtTimestamps(this.stamps);
  }
  async frame(): Promise<Visual | null> {
    if (!this.iter || this.done) return this.last;
    const r = await this.iter.next();
    if (r.done) { this.done = true; return this.last; }
    if (r.value) {
      const c = r.value.canvas;
      this.last = { src: c, w: c.width, h: c.height };
    }
    return this.last;
  }
  close() { void this.iter?.return(undefined); }
}

export async function exportProject(p: Project, opts: ExportOptions): Promise<Blob> {
  const fps = opts.fps ?? p.fps ?? 30;
  const { width, height } = outputSize(p.aspect, opts.resolution);
  const duration = projectDuration(p);
  if (duration <= 0) throw new Error('El proyecto está vacío');
  const report = opts.onProgress ?? (() => {});

  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height });
  if (!videoCodec) throw new Error(`Este navegador no puede codificar video a ${width}×${height}. Prueba una resolución menor.`);

  report(0, 'audio');
  await ensureAac();
  const audio = await mixProjectAudio(p);
  const audioCodec = audio ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }) : null;

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false }) as unknown as CanvasRenderingContext2D;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const bitrate = opts.quality === 'high' ? QUALITY_VERY_HIGH : opts.quality === 'medium' ? QUALITY_HIGH : QUALITY_MEDIUM;
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, bitrate, keyFrameInterval: 2, latencyMode: 'quality' });
  output.addVideoTrack(videoSource, { frameRate: fps });
  let audioSource: AudioBufferSource | null = null;
  if (audio && audioCodec) {
    audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: opts.quality === 'low' ? 128e3 : 192e3 });
    output.addAudioTrack(audioSource);
  }
  await output.start();

  // Frame readers for each video clip, opened when first needed.
  const readers = new Map<string, ClipFrames>();
  const videoClips = p.tracks.filter((t) => !t.hidden && t.kind !== 'audio').flatMap((t) => t.clips).filter((c): c is MediaClip => c.type === 'video');
  const images = new Map<string, ImageBitmap | null>();
  for (const c of p.tracks.flatMap((t) => t.clips)) if (c.type === 'image' && !images.has(c.mediaId)) images.set(c.mediaId, await bitmap(c.mediaId));

  const total = Math.ceil(duration * fps);
  try {
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
      const t = i / fps;
      const frames = new Map<string, Visual | null>();
      for (const c of videoClips) {
        if (t < c.start || t >= clipEnd(c)) {
          if (t >= clipEnd(c) && readers.has(c.id)) { readers.get(c.id)!.close(); readers.delete(c.id); }
          continue;
        }
        let r = readers.get(c.id);
        if (!r) {
          const stamps: number[] = [];
          for (let k = i; k < total && k / fps < clipEnd(c); k++) stamps.push(Math.max(0, sourceTime(c, k / fps)));
          r = new ClipFrames(c, stamps, width, height); await r.init(); readers.set(c.id, r);
        }
        frames.set(c.id, await r.frame());
      }
      renderFrame(ctx, p, t, width, height, (clip) => {
        if (clip.type === 'video') return frames.get(clip.id) ?? null;
        const b = images.get(clip.mediaId);
        return b ? { src: b, w: b.width, h: b.height } : null;
      });
      await videoSource.add(t, 1 / fps);
      if (i % 5 === 0) report(i / total, 'video');
    }
    videoSource.close();
    if (audio && audioSource) {
      report(1, 'audio-encode');
      await audioSource.add(audio);
      audioSource.close();
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    readers.forEach((r) => r.close());
  }
  report(1, 'done');
  const buf = (output.target as BufferTarget).buffer!;
  return new Blob([buf], { type: 'video/mp4' });
}

export const PLATFORM_PRESETS = [
  { id: 'tiktok', name: 'TikTok', aspect: '9:16', maxSec: 600, note: 'MP4 · H.264 · 9:16' },
  { id: 'reels', name: 'Instagram Reels', aspect: '9:16', maxSec: 180, note: 'MP4 · 9:16 · hasta 3 min' },
  { id: 'shorts', name: 'YouTube Shorts', aspect: '9:16', maxSec: 180, note: 'MP4 · 9:16 · hasta 3 min' },
  { id: 'fb', name: 'Facebook Reels', aspect: '9:16', maxSec: 90, note: 'MP4 · 9:16 · hasta 90 s' },
  { id: 'youtube', name: 'YouTube', aspect: '16:9', maxSec: 43200, note: 'MP4 · 16:9' },
  { id: 'square', name: 'Feed 1:1', aspect: '1:1', maxSec: 600, note: 'MP4 · 1:1' },
] as const;
