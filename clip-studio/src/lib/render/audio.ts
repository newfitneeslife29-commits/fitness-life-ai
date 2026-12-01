import type { MediaClip, Project } from '../project';
import { clipEnd, projectDuration } from '../project';
import { getMediaBlob, getMediaMeta } from '../db';

const bufCache = new Map<string, Promise<AudioBuffer | null>>();
let decodeCtx: OfflineAudioContext | null = null;

/** Decodes a media file's audio once (videos too); null when it has no sound. */
export function decodedAudio(mediaId: string): Promise<AudioBuffer | null> {
  if (!bufCache.has(mediaId)) {
    bufCache.set(mediaId, (async () => {
      const blob = await getMediaBlob(mediaId);
      if (!blob) return null;
      decodeCtx ??= new OfflineAudioContext(2, 1, 48000);
      try { return await decodeCtx.decodeAudioData(await blob.arrayBuffer()); } catch { return null; }
    })());
  }
  return bufCache.get(mediaId)!;
}

/** Clips that make sound (audio clips and videos on unmuted tracks). */
export function audibleClips(p: Project): MediaClip[] {
  const out: MediaClip[] = [];
  for (const tr of p.tracks) {
    if (tr.muted) continue;
    for (const c of tr.clips) if ((c.type === 'audio' || c.type === 'video') && (c as MediaClip).volume > 0) out.push(c as MediaClip);
  }
  return out;
}

/**
 * Schedules every audible clip on an AudioContext, starting at timeline time `from`.
 * Used both for live preview (AudioContext) and for export (OfflineAudioContext).
 */
export async function scheduleAudio(ctx: BaseAudioContext, p: Project, from: number, when: number, dest: AudioNode = ctx.destination): Promise<AudioScheduledSourceNode[]> {
  const nodes: AudioScheduledSourceNode[] = [];
  for (const c of audibleClips(p)) {
    const end = clipEnd(c);
    if (end <= from) continue;
    if (c.type === 'video') {
      const meta = await getMediaMeta(c.mediaId);
      if (meta && meta.hasAudio === false) continue;
    }
    const buf = await decodedAudio(c.mediaId);
    if (!buf) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = c.speed;
    const gain = ctx.createGain();
    src.connect(gain).connect(dest);
    const localStart = Math.max(0, from - c.start); // timeline seconds already elapsed
    const startAt = when + Math.max(0, c.start - from);
    const offset = c.offset + localStart * c.speed;
    const dur = (c.duration - localStart) * c.speed;
    if (dur <= 0 || offset >= buf.duration) continue;
    // Volume with fades, written as automation on the timeline.
    const g = gain.gain;
    const v = c.volume;
    const tl = (x: number) => startAt + Math.max(0, x - localStart);
    g.setValueAtTime(c.fadeIn > localStart ? v * (localStart / c.fadeIn) : v, startAt);
    if (c.fadeIn > localStart) g.linearRampToValueAtTime(v, tl(c.fadeIn));
    if (c.fadeOut > 0) {
      const fs = Math.max(localStart, c.duration - c.fadeOut);
      g.setValueAtTime(v, tl(fs));
      g.linearRampToValueAtTime(0.0001, tl(c.duration));
    }
    src.start(startAt, offset, Math.min(dur, buf.duration - offset));
    nodes.push(src);
  }
  return nodes;
}

/** Renders the whole project's sound to one stereo AudioBuffer. */
export async function mixProjectAudio(p: Project, sampleRate = 48000): Promise<AudioBuffer | null> {
  const duration = projectDuration(p);
  if (duration <= 0 || !audibleClips(p).length) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
  // A gentle limiter keeps voice + music + effects from clipping.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -6; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  const nodes = await scheduleAudio(ctx, p, 0, 0, comp);
  if (!nodes.length) return null;
  return ctx.startRendering();
}
