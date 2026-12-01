import type { Highlight } from './ai/highlights';
import { remapWords, removeSilences } from './ai/highlights';
import { trackFaces } from './ai/vision';
import { getMediaBlob, saveProject, type MediaItem } from './db';
import { CAPTION_PRESETS, mediaClip, newProject, textClip, type Aspect, type FocusKey, type Project, type Word } from './project';

export interface ClipOptions { aspect: Aspect; removeSilence: boolean; faceTrack: boolean; captions: keyof typeof CAPTION_PRESETS | 'off'; titleOverlay: boolean }

export async function buildClipProject(media: MediaItem, words: Word[], h: Highlight, o: ClipOptions, onProgress?: (stage: string, p: number) => void): Promise<Project> {
  const segs: [number, number][] = o.removeSilence ? removeSilences(words, h.start, h.end) : [[h.start, h.end]];
  let focus: FocusKey[] | undefined;
  const srcAspect = (media.width ?? 16) / (media.height ?? 9);
  const outAspect = o.aspect === '9:16' ? 9 / 16 : o.aspect === '16:9' ? 16 / 9 : 1;
  if (o.faceTrack && media.kind === 'video' && Math.abs(srcAspect - outAspect) > 0.1) {
    const blob = await getMediaBlob(media.id);
    if (blob) {
      try { focus = await trackFaces(blob, h.start, h.end, 0.33, (p) => onProgress?.('faces', p)); } catch (e) { console.warn('face tracking failed', e); }
    }
  }
  const p = newProject(h.title.slice(0, 60) || 'Clip', o.aspect);
  p.background = { type: 'color', color: '#000000', color2: '#000000' };
  const [videoTr, textTr] = p.tracks;
  let t = 0;
  for (const [a, b] of segs) {
    if (media.kind === 'video') videoTr.clips.push(mediaClip('video', media.id, t, b - a, { offset: a, focus }));
    else p.tracks[2].clips.push(mediaClip('audio', media.id, t, b - a, { offset: a }));
    t += b - a;
  }
  p.captions.words = remapWords(words, segs);
  if (o.captions === 'off') p.captions.enabled = false;
  else p.captions.style = { ...p.captions.style, ...CAPTION_PRESETS[o.captions], preset: o.captions, y: o.aspect === '16:9' ? 0.82 : 0.72 };
  if (o.titleOverlay) textTr.clips.push(textClip(h.title, 0, Math.min(3, t), { y: 0.14, size: 58, bg: 'rgba(0,0,0,0.6)', strokeWidth: 0, anim: 'pop' }));
  p.meta = { sourceMedia: media.id, highlight: h };
  await saveProject(p);
  return p;
}

const PLATFORMS = /(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|vimeo\.com|twitch\.tv|kick\.com|dailymotion\.com)/i;
export const isPlatformUrl = (u: string) => PLATFORMS.test(u);

/** Downloads a direct media URL the user is allowed to use (needs CORS from the server). */
export async function fetchMediaUrl(url: string, onProgress?: (p: number) => void): Promise<Blob> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (!/video|audio|octet-stream/.test(type)) throw new Error('not-media');
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    if (total) onProgress?.(loaded / total);
  }
  return new Blob(chunks as BlobPart[], { type: type.includes('octet') ? 'video/mp4' : type.split(';')[0] });
}
