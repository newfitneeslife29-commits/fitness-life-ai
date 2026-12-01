import type { Script, Scene } from './ai/script';
import { splitScenes, templatePublish } from './ai/script';
import { makeSfx } from './audio/sfx';
import { synthesize } from './ai/tts';
import { generateImage, STYLES, type ImageSettings } from './ai/images';
import { composeMusic, type Mood } from './audio/music';
import { audioBufferToWav } from './audio/wav';
import { wordsFromText } from './render/captions';
import { addMedia, saveProject } from './db';
import { CAPTION_PRESETS, defaultFilters, mediaClip, newProject, textClip, type Aspect, type Project, type TransitionType, type Word } from './project';
import type { VoiceSettings } from '../components/VoiceControls';
import { rng, pick } from './util';

export interface VideoPlan {
  script: Script;
  aspect: Aspect;
  voice: VoiceSettings;
  images: ImageSettings;
  style: keyof typeof STYLES;
  mood: Mood | 'none';
  musicVolume: number;
  captions: keyof typeof CAPTION_PRESETS | 'off';
  transition: TransitionType | 'mixed';
  showTitle: boolean;
  /** Whooshes on cuts, an impact on the hook and a riser before the ending. */
  soundFx?: boolean;
  /** Progress bar, vignette and end card. */
  polish?: boolean;
}

export type Step = 'scenes' | 'voice' | 'images' | 'music' | 'assemble';
export interface PipelineProgress { step: Step; done: number; total: number; detail?: string }

const imgSize = (a: Aspect) => (a === '9:16' ? [768, 1344] : a === '16:9' ? [1344, 768] : [1024, 1024]);

export async function buildVideo(plan: VideoPlan, onProgress: (p: PipelineProgress) => void, signal?: AbortSignal): Promise<Project> {
  const check = () => { if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  const r = rng(Date.now());
  onProgress({ step: 'scenes', done: 0, total: 1 });
  const scenes: Scene[] = splitScenes(plan.script);
  check();

  // 1) Narration per scene: real durations drive the whole timeline.
  const voices: { mediaId: string | null; duration: number; sentences: number[] }[] = [];
  let voiceError: string | null = null;
  for (let i = 0; i < scenes.length; i++) {
    onProgress({ step: 'voice', done: i, total: scenes.length });
    if (!voiceError) {
      try {
        const v = await synthesize(scenes[i].text, { ...plan.voice, onProgress: (p) => p.stage === 'download' && onProgress({ step: 'voice', done: i, total: scenes.length, detail: `${Math.round((p.loaded / (p.total || 1)) * 100)}%` }) });
        const m = await addMedia(v.blob, `Voz ${i + 1} — ${plan.script.title}`, 'tts');
        voices.push({ mediaId: m.id, duration: v.duration, sentences: v.sentenceDurations });
        check();
        continue;
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        // No voice (e.g. offline and not downloaded yet): keep going with reading-speed timing.
        voiceError = (e as Error).message;
      }
    }
    const secs = Math.max(1.5, scenes[i].text.split(/\s+/).length / 2.6);
    const sents = scenes[i].text.split(/(?<=[.!?…])\s+/).filter((x) => x.trim());
    voices.push({ mediaId: null, duration: secs, sentences: sents.map((x) => (secs * x.length) / Math.max(1, scenes[i].text.length)) });
  }

  // 2) One image per scene.
  const [w, h] = imgSize(plan.aspect);
  const imageIds: string[] = [];
  let fellBack = 0;
  const skip = new Set<import('./ai/images').ImageProvider>();
  for (let i = 0; i < scenes.length; i++) {
    onProgress({ step: 'images', done: i, total: scenes.length, detail: fellBack ? `${fellBack} alternativas` : undefined });
    const prompt = `${scenes[i].visual}, ${STYLES[plan.style]}`;
    const img = await generateImage(prompt, w, h, Math.floor(r() * 1e6), plan.images, skip);
    if (img.fellBack) fellBack++;
    const m = await addMedia(img.blob, `Escena ${i + 1} — ${plan.script.title}`, `image-${img.provider}`, { credit: img.credit });
    imageIds.push(m.id);
    check();
  }

  // 3) Timeline.
  const gap = 0.12;
  const starts: number[] = [];
  let t = 0.2;
  for (const v of voices) { starts.push(t); t += v.duration + gap; }
  const total = t + 0.6;

  let musicId: string | null = null;
  if (plan.mood !== 'none') {
    onProgress({ step: 'music', done: 0, total: 1 });
    const buf = await composeMusic({ mood: plan.mood, duration: total, intensity: 0.6, seed: Math.floor(r() * 1e6) });
    musicId = (await addMedia(audioBufferToWav(buf), `Música ${plan.mood} — ${plan.script.title}`, 'music')).id;
    check();
  }

  onProgress({ step: 'assemble', done: 0, total: 1 });
  const p = newProject(plan.script.title || 'Video IA', plan.aspect);
  const [videoTr, textTr, voiceTr, musicTr] = p.tracks;
  const transitions: TransitionType[] = ['fade', 'zoom', 'slide-left', 'blur', 'slide-up', 'wipe'];
  const xf = 0.4;
  scenes.forEach((_, i) => {
    const start = i === 0 ? 0 : starts[i] - xf / 2;
    const end = i === scenes.length - 1 ? total : starts[i + 1] + xf / 2;
    // Slow camera moves (Ken Burns) bring still images to life.
    const zoomIn = r() > 0.4;
    const from = { x: 0.5 + (r() - 0.5) * 0.12, y: 0.5 + (r() - 0.5) * 0.12, scale: zoomIn ? 1 : 1.18 };
    const to = { x: 0.5 + (r() - 0.5) * 0.12, y: 0.5 + (r() - 0.5) * 0.12, scale: zoomIn ? 1.18 : 1 };
    const tr: TransitionType = plan.transition === 'mixed' ? pick(r, transitions) : plan.transition;
    videoTr.clips.push(mediaClip('image', imageIds[i], start, end - start, { kenBurns: { from, to }, filters: { ...defaultFilters(), contrast: 1.06, saturation: 1.1 }, transition: i === 0 ? undefined : { type: tr, duration: xf } }));
    const vid = voices[i].mediaId;
    if (vid) voiceTr.clips.push(mediaClip('audio', vid, starts[i], voices[i].duration));
  });
  if (musicId) musicTr.clips.push(mediaClip('audio', musicId, 0, total, { volume: plan.musicVolume, fadeIn: 0.5, fadeOut: 1.5 }));
  if (plan.soundFx !== false) {
    // Sound design: the details that make it feel edited by a professional.
    const sfxTrack = { id: `sfx-${p.id}`, kind: 'audio' as const, name: 'Efectos', clips: [] as ReturnType<typeof mediaClip>[] };
    const whoosh = (await addMedia(audioBufferToWav(await makeSfx('whoosh', { intensity: 0.6 })), 'Whoosh', 'sfx')).id;
    const impact = (await addMedia(audioBufferToWav(await makeSfx('impact', { intensity: 0.5, duration: 2.5 })), 'Impacto', 'sfx')).id;
    sfxTrack.clips.push(mediaClip('audio', impact, 0, 2.5, { volume: 0.45 }));
    for (let i = 1; i < scenes.length; i++) sfxTrack.clips.push(mediaClip('audio', whoosh, Math.max(0, starts[i] - xf / 2 - 0.5), 1, { volume: 0.3 }));
    if (scenes.length > 2) {
      const riser = (await addMedia(audioBufferToWav(await makeSfx('riser', { intensity: 0.4, duration: 2 })), 'Riser', 'sfx')).id;
      sfxTrack.clips.push(mediaClip('audio', riser, Math.max(0, starts[scenes.length - 1] - 2), 2, { volume: 0.25, fadeOut: 0.2 }));
    }
    p.tracks.push(sfxTrack);
  }
  if (plan.polish !== false) {
    p.overlays = { progressBar: true, vignette: true, accent: '#ffb066' };
    const cta = plan.script.cta?.trim() || (plan.script.lang === 'es' ? '¡Síguenos para más!' : 'Follow for more!');
    const endStart = Math.max(0, total - 2.8);
    textTr.clips.push(textClip(cta.length > 40 ? (plan.script.lang === 'es' ? '¡Síguenos para más!' : 'Follow for more!') : cta, endStart, total - endStart, { y: 0.14, size: plan.aspect === '16:9' ? 56 : 62, bg: '#ffb066', color: '#0a0a0a', strokeWidth: 0, anim: 'pop', shadow: false }));
  }
  if (plan.showTitle && plan.script.title) {
    textTr.clips.push(textClip(plan.script.title, 0, Math.min(3, voices[0]?.duration ?? 3), { y: plan.aspect === '16:9' ? 0.18 : 0.16, size: plan.aspect === '16:9' ? 64 : 70, bg: 'rgba(0,0,0,0.45)', strokeWidth: 0, anim: 'pop' }));
  }

  // 4) Captions synced to each sentence of the real voice.
  const words: Word[] = [];
  scenes.forEach((sc, i) => {
    const sentences = sc.text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim());
    let st = starts[i];
    sentences.forEach((s, j) => {
      const d = voices[i].sentences[j] ?? voices[i].duration / sentences.length;
      words.push(...wordsFromText(s, st, st + Math.max(0.2, d - 0.2)));
      st += d;
    });
  });
  p.captions.words = words;
  if (plan.captions === 'off') p.captions.enabled = false;
  else p.captions.style = { ...p.captions.style, ...CAPTION_PRESETS[plan.captions], preset: plan.captions, y: plan.aspect === '16:9' ? 0.82 : 0.7 };
  p.meta = { script: plan.script, voiceError, imageFallbacks: fellBack, publish: plan.script.publish?.description ? plan.script.publish : templatePublish(plan.script) };
  await saveProject(p);
  onProgress({ step: 'assemble', done: 1, total: 1 });
  return p;
}
