import { createStore, get, set, del, values, keys } from 'idb-keyval';
import type { Project } from './project';
import { uid } from './util';

// Everything is stored on the device (IndexedDB): projects and the media files
// they use. Nothing heavy is uploaded anywhere, so there are no storage bills.
const projectsStore = createStore('clip-studio-projects', 'projects');
const mediaMetaStore = createStore('clip-studio-media-meta', 'meta');
const mediaBlobStore = createStore('clip-studio-media-blobs', 'blobs');

export type MediaKind = 'video' | 'image' | 'audio' | 'model3d';
export interface MediaItem {
  id: string;
  name: string;
  kind: MediaKind;
  mime: string;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  createdAt: number;
  /** Where it came from: upload, tts, music, sfx, ai-image, stock, 3d... */
  source: string;
  credit?: string;
  thumb?: string;
}

export async function listProjects(): Promise<Project[]> {
  const all = (await values<Project>(projectsStore)) ?? [];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export const getProject = (id: string) => get<Project>(id, projectsStore);
export async function saveProject(p: Project) { await set(p.id, p, projectsStore); }
export const deleteProject = (id: string) => del(id, projectsStore);

export async function listMedia(): Promise<MediaItem[]> {
  const all = (await values<MediaItem>(mediaMetaStore)) ?? [];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}
export const getMediaMeta = (id: string) => get<MediaItem>(id, mediaMetaStore);
export const getMediaBlob = (id: string) => get<Blob>(id, mediaBlobStore);
export async function deleteMedia(id: string) { await del(id, mediaMetaStore); await del(id, mediaBlobStore); }
export async function mediaCount() { return (await keys(mediaMetaStore)).length; }

const listeners = new Set<() => void>();
export const onMediaChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Reads size/duration of a blob and stores it in the library. */
export async function addMedia(blob: Blob, name: string, source: string, extra: Partial<MediaItem> = {}): Promise<MediaItem> {
  const kind: MediaKind = extra.kind ?? (blob.type.startsWith('video') ? 'video' : blob.type.startsWith('audio') ? 'audio' : blob.type.startsWith('image') ? 'image' : 'model3d');
  const info = await probe(blob, kind);
  const item: MediaItem = { id: uid(), name, kind, mime: blob.type, size: blob.size, createdAt: Date.now(), source, ...info, ...extra };
  await set(item.id, blob, mediaBlobStore);
  await set(item.id, item, mediaMetaStore);
  listeners.forEach((l) => l());
  return item;
}

async function probe(blob: Blob, kind: MediaKind): Promise<Partial<MediaItem>> {
  if (typeof document === 'undefined') return {};
  const url = URL.createObjectURL(blob);
  try {
    if (kind === 'image') {
      const img = await loadImage(url);
      return { width: img.naturalWidth, height: img.naturalHeight, thumb: thumbFrom(img, img.naturalWidth, img.naturalHeight) };
    }
    if (kind === 'video' || kind === 'audio') {
      const el = document.createElement(kind);
      el.preload = 'metadata';
      el.muted = true;
      (el as HTMLVideoElement).playsInline = true;
      el.src = url;
      await new Promise<void>((res, rej) => { el.onloadedmetadata = () => res(); el.onerror = () => rej(new Error('No se pudo leer el archivo')); });
      let duration = el.duration;
      if (!isFinite(duration)) {
        // WebM from MediaRecorder reports Infinity until seeked to the end.
        el.currentTime = 1e7;
        await new Promise((r) => (el.ontimeupdate = r));
        duration = el.duration;
      }
      const out: Partial<MediaItem> = { duration: isFinite(duration) ? duration : 0 };
      if (kind === 'video') {
        const v = el as HTMLVideoElement;
        out.width = v.videoWidth; out.height = v.videoHeight;
        try {
          v.currentTime = Math.min(1, (out.duration ?? 0) / 3);
          await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); });
          out.thumb = thumbFrom(v, v.videoWidth, v.videoHeight);
        } catch { /* thumbnail is optional */ }
        out.hasAudio = true;
      }
      return out;
    }
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('No se pudo cargar la imagen'));
    img.src = src;
  });
}

export function thumbFrom(src: CanvasImageSource, w: number, h: number, max = 240): string {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  try { return c.toDataURL('image/jpeg', 0.7); } catch { return ''; }
}

/** Object URLs for media blobs, cached for the session. */
const urlCache = new Map<string, string>();
export async function mediaUrl(id: string): Promise<string | null> {
  if (urlCache.has(id)) return urlCache.get(id)!;
  const b = await getMediaBlob(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urlCache.set(id, u);
  return u;
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e) return null;
    try { await navigator.storage.persist?.(); } catch { /* optional */ }
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch { return null; }
}
