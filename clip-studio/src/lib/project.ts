import { uid } from './util';

export type Aspect = '9:16' | '16:9' | '1:1';
export type TransitionType = 'none' | 'fade' | 'zoom' | 'slide-left' | 'slide-up' | 'wipe' | 'blur';
export type TextAnim = 'none' | 'fade' | 'pop' | 'slide-up' | 'typewriter';

export interface Filters {
  brightness: number; // 1 = unchanged
  contrast: number;
  saturation: number;
  blur: number; // px at 1080p
  grayscale: number; // 0..1
  sepia: number;
  hue: number; // degrees
}
export const defaultFilters = (): Filters => ({ brightness: 1, contrast: 1, saturation: 1, blur: 0, grayscale: 0, sepia: 0, hue: 0 });

export const FILTER_PRESETS: Record<string, Partial<Filters>> = {
  none: {},
  cinema: { contrast: 1.15, saturation: 0.85, brightness: 0.95 },
  vivid: { saturation: 1.45, contrast: 1.1 },
  warm: { sepia: 0.25, saturation: 1.15, hue: -8 },
  cold: { hue: 12, saturation: 0.9, brightness: 1.02 },
  noir: { grayscale: 1, contrast: 1.3 },
  vintage: { sepia: 0.55, contrast: 0.9, brightness: 1.05 },
  dream: { blur: 1.5, brightness: 1.1, saturation: 1.2 },
};

/** Point the camera looks at, in source coordinates 0..1 (used by face tracking). */
export interface FocusKey { t: number; x: number; y: number }
export interface KenBurns { from: { x: number; y: number; scale: number }; to: { x: number; y: number; scale: number } }

interface ClipBase {
  id: string;
  /** Position on the timeline, seconds. */
  start: number;
  duration: number;
  transition?: { type: TransitionType; duration: number };
}

export interface MediaClip extends ClipBase {
  type: 'video' | 'image' | 'audio';
  mediaId: string;
  /** Where playback starts inside the source, seconds. */
  offset: number;
  speed: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  fit: 'cover' | 'contain';
  filters: Filters;
  focus?: FocusKey[];
  kenBurns?: KenBurns;
  opacity?: number;
  /** Picture-in-picture box (0..1 of the frame). Undefined = full frame. */
  box?: { x: number; y: number; w: number; h: number };
}

export interface TextStyle {
  font: string;
  size: number; // relative to 1080 px of frame height
  color: string;
  stroke: string;
  strokeWidth: number;
  bg: string; // '' = none
  x: number; // 0..1 centre
  y: number;
  align: 'left' | 'center' | 'right';
  weight: number;
  anim: TextAnim;
  shadow: boolean;
}
export const defaultTextStyle = (): TextStyle => ({
  font: 'Inter', size: 72, color: '#ffffff', stroke: '#000000', strokeWidth: 6, bg: '', x: 0.5, y: 0.2,
  align: 'center', weight: 800, anim: 'pop', shadow: true,
});

export interface TextClip extends ClipBase {
  type: 'text';
  text: string;
  style: TextStyle;
}

export type Clip = MediaClip | TextClip;

export interface Track {
  id: string;
  kind: 'video' | 'audio' | 'text';
  name: string;
  muted?: boolean;
  hidden?: boolean;
  clips: Clip[];
}

export interface Word { text: string; start: number; end: number }

export interface CaptionStyle {
  preset: string;
  font: string;
  size: number;
  color: string;
  highlight: string;
  stroke: string;
  box: string; // '' = none
  y: number;
  wordsPerLine: number;
  uppercase: boolean;
  anim: 'none' | 'pop' | 'bounce' | 'karaoke';
}

export interface Captions {
  enabled: boolean;
  words: Word[];
  style: CaptionStyle;
}

export const CAPTION_PRESETS: Record<string, Partial<CaptionStyle>> = {
  bold: { font: 'Inter', color: '#ffffff', highlight: '#ffb066', stroke: '#000000', box: '', uppercase: true, anim: 'pop', wordsPerLine: 3 },
  karaoke: { font: 'Inter', color: '#ffffff', highlight: '#22d3ee', stroke: '#000000', box: '', uppercase: false, anim: 'karaoke', wordsPerLine: 5 },
  box: { font: 'Inter', color: '#0a0a0a', highlight: '#ff6b00', stroke: '', box: '#ffffff', uppercase: false, anim: 'none', wordsPerLine: 4 },
  neon: { font: 'Inter', color: '#ffffff', highlight: '#a3ff12', stroke: '#7c3aed', box: '', uppercase: true, anim: 'bounce', wordsPerLine: 2 },
  minimal: { font: 'Georgia', color: '#ffffff', highlight: '#ffffff', stroke: '', box: 'rgba(0,0,0,0.55)', uppercase: false, anim: 'none', wordsPerLine: 6 },
  comic: { font: 'Impact', color: '#fff200', highlight: '#ff2d55', stroke: '#000000', box: '', uppercase: true, anim: 'bounce', wordsPerLine: 2 },
};

export const defaultCaptionStyle = (): CaptionStyle => ({
  preset: 'bold', font: 'Inter', size: 76, color: '#ffffff', highlight: '#ffb066', stroke: '#000000', box: '',
  y: 0.72, wordsPerLine: 3, uppercase: true, anim: 'pop',
});

export interface Background { type: 'color' | 'gradient'; color: string; color2: string }

export interface Project {
  id: string;
  name: string;
  aspect: Aspect;
  fps: number;
  createdAt: number;
  updatedAt: number;
  tracks: Track[];
  captions: Captions;
  background: Background;
  /** Finishing touches drawn over everything. */
  overlays?: { progressBar?: boolean; vignette?: boolean; accent?: string };
  /** Small JPEG data URL for the project list. */
  thumb?: string;
  /** Free-form origin info (script, idea...). */
  meta?: Record<string, unknown>;
}

export function newProject(name: string, aspect: Aspect = '9:16'): Project {
  const now = Date.now();
  return {
    id: uid(), name, aspect, fps: 30, createdAt: now, updatedAt: now,
    tracks: [
      { id: uid(), kind: 'video', name: 'Video 1', clips: [] },
      { id: uid(), kind: 'text', name: 'Texto', clips: [] },
      { id: uid(), kind: 'audio', name: 'Voz', clips: [] },
      { id: uid(), kind: 'audio', name: 'Música', clips: [] },
    ],
    captions: { enabled: true, words: [], style: defaultCaptionStyle() },
    background: { type: 'gradient', color: '#111111', color2: '#2a1606' },
  };
}

export function mediaClip(type: MediaClip['type'], mediaId: string, start: number, duration: number, extra: Partial<MediaClip> = {}): MediaClip {
  return {
    id: uid(), type, mediaId, start, duration, offset: 0, speed: 1, volume: 1, fadeIn: 0, fadeOut: 0, fit: 'cover',
    filters: defaultFilters(), ...extra,
  };
}

export function textClip(text: string, start: number, duration: number, style: Partial<TextStyle> = {}): TextClip {
  return { id: uid(), type: 'text', text, start, duration, style: { ...defaultTextStyle(), ...style } };
}

export const clipEnd = (c: Clip) => c.start + c.duration;

export function projectDuration(p: Project): number {
  let d = 0;
  for (const t of p.tracks) for (const c of t.clips) d = Math.max(d, clipEnd(c));
  for (const w of p.captions.words) d = Math.max(d, w.end);
  return d;
}

export function outputSize(aspect: Aspect, height: number): { width: number; height: number } {
  // "height" is the short side label (720/1080/2160), as platforms name resolutions.
  const even = (n: number) => Math.round(n / 2) * 2;
  if (aspect === '9:16') return { width: height, height: even((height * 16) / 9) };
  if (aspect === '16:9') return { width: even((height * 16) / 9), height };
  return { width: height, height };
}

/** Splits a clip at timeline time `t`. Returns the new project tracks (pure). */
export function splitClip(track: Track, clipId: string, t: number): Track {
  const c = track.clips.find((x) => x.id === clipId);
  if (!c || t <= c.start + 0.05 || t >= clipEnd(c) - 0.05) return track;
  const leftDur = t - c.start;
  const left = { ...c, duration: leftDur } as Clip;
  const right = { ...structuredClone(c), id: uid(), start: t, duration: c.duration - leftDur, transition: undefined } as Clip;
  if (right.type !== 'text') {
    const mc = right as MediaClip;
    mc.offset = (c as MediaClip).offset + leftDur * (c as MediaClip).speed;
    mc.fadeIn = 0;
    (left as MediaClip).fadeOut = 0;
    if (mc.kenBurns) {
      // Keep the motion continuous across the cut.
      const kb = mc.kenBurns, f = leftDur / c.duration;
      const mid = { x: kb.from.x + (kb.to.x - kb.from.x) * f, y: kb.from.y + (kb.to.y - kb.from.y) * f, scale: kb.from.scale + (kb.to.scale - kb.from.scale) * f };
      (left as MediaClip).kenBurns = { from: kb.from, to: mid };
      mc.kenBurns = { from: mid, to: kb.to };
    }
  }
  return { ...track, clips: track.clips.flatMap((x) => (x.id === clipId ? [left, right] : [x])) };
}

/** Moves later words when the timeline changes are not needed: captions are absolute. */
export function shiftWords(words: Word[], by: number): Word[] {
  return words.map((w) => ({ ...w, start: w.start + by, end: w.end + by }));
}
