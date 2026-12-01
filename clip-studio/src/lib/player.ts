import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaClip, Project } from './project';
import { clipEnd, outputSize, projectDuration } from './project';
import { mediaUrl } from './db';
import { renderFrame, sourceTime, type Visual } from './render/draw';
import { scheduleAudio } from './render/audio';

let sharedCtx: AudioContext | null = null;
const audioCtx = () => (sharedCtx ??= new AudioContext());

/** Real-time preview of a project on a canvas, with synced audio. */
export function usePlayer(project: Project | null, previewHeight = 640) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timeRef = useRef(0);
  const projRef = useRef(project);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const images = useRef(new Map<string, HTMLImageElement>());
  const nodes = useRef<AudioScheduledSourceNode[]>([]);
  const clock = useRef<{ t0: number; c0: number } | null>(null);
  const raf = useRef(0);
  const [, setLoaded] = useState(0);
  projRef.current = project;
  const duration = project ? projectDuration(project) : 0;

  // Load media elements for every clip.
  useEffect(() => {
    if (!project) return;
    let alive = true;
    const clips = project.tracks.flatMap((t) => t.clips).filter((c): c is MediaClip => c.type === 'video' || c.type === 'image');
    (async () => {
      for (const c of clips) {
        if (c.type === 'video' && !videos.current.has(c.id)) {
          const url = await mediaUrl(c.mediaId);
          if (!url || !alive) continue;
          const v = document.createElement('video');
          v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
          v.src = url;
          v.addEventListener('seeked', () => draw());
          v.addEventListener('loadeddata', () => { setLoaded((n) => n + 1); draw(); });
          videos.current.set(c.id, v);
        }
        if (c.type === 'image' && !images.current.has(c.mediaId)) {
          const url = await mediaUrl(c.mediaId);
          if (!url || !alive) continue;
          const img = new Image();
          img.onload = () => { setLoaded((n) => n + 1); draw(); };
          img.src = url;
          images.current.set(c.mediaId, img);
        }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.tracks]);

  useEffect(() => () => { videos.current.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); stopAudio(); cancelAnimationFrame(raf.current); }, []);

  const visual = useCallback((clip: MediaClip): Visual | null => {
    if (clip.type === 'video') {
      const v = videos.current.get(clip.id);
      return v && v.readyState >= 2 ? { src: v, w: v.videoWidth, h: v.videoHeight } : null;
    }
    const img = images.current.get(clip.mediaId);
    return img?.complete && img.naturalWidth ? { src: img, w: img.naturalWidth, h: img.naturalHeight } : null;
  }, []);

  const draw = useCallback(() => {
    const c = canvasRef.current, p = projRef.current;
    if (!c || !p) return;
    const { width, height } = outputSize(p.aspect, 1080);
    const scale = Math.min(2, window.devicePixelRatio || 1) * (previewHeight / Math.max(width, height));
    const W = Math.round(width * scale), H = Math.round(height * scale);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    renderFrame(c.getContext('2d')!, p, timeRef.current, W, H, visual);
  }, [previewHeight, visual]);

  const syncVideos = useCallback((t: number, play: boolean) => {
    const p = projRef.current;
    if (!p) return;
    for (const tr of p.tracks) for (const c of tr.clips) {
      if (c.type !== 'video') continue;
      const v = videos.current.get(c.id);
      if (!v) continue;
      const active = t >= c.start - 0.3 && t < clipEnd(c);
      const st = Math.max(0, sourceTime(c, t));
      if (!active) { if (!v.paused) v.pause(); continue; }
      v.playbackRate = c.speed;
      if (play) {
        if (Math.abs(v.currentTime - st) > 0.3) v.currentTime = st;
        if (v.paused && t >= c.start) v.play().catch(() => {});
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - st) > 0.04) v.currentTime = st;
      }
    }
  }, []);

  function stopAudio() {
    nodes.current.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } });
    nodes.current = [];
  }

  const pause = useCallback(() => {
    cancelAnimationFrame(raf.current);
    clock.current = null;
    stopAudio();
    setPlaying(false);
    syncVideos(timeRef.current, false);
  }, [syncVideos]);

  const play = useCallback(async () => {
    const p = projRef.current;
    if (!p) return;
    if (timeRef.current >= projectDuration(p) - 0.05) timeRef.current = 0;
    const ctx = audioCtx();
    await ctx.resume();
    stopAudio();
    const when = ctx.currentTime + 0.08;
    nodes.current = await scheduleAudio(ctx, p, timeRef.current, when);
    clock.current = { t0: timeRef.current, c0: when };
    setPlaying(true);
    const loop = () => {
      const cl = clock.current, pp = projRef.current;
      if (!cl || !pp) return;
      const t = Math.max(cl.t0, cl.t0 + (ctx.currentTime - cl.c0));
      timeRef.current = t;
      if (t >= projectDuration(pp)) { timeRef.current = projectDuration(pp); setTime(timeRef.current); pause(); draw(); return; }
      syncVideos(t, true);
      draw();
      setTime(t);
      raf.current = requestAnimationFrame(loop);
    };
    loop();
  }, [draw, pause, syncVideos]);

  const seek = useCallback((t: number) => {
    const wasPlaying = !!clock.current;
    if (wasPlaying) pause();
    timeRef.current = Math.max(0, t);
    setTime(timeRef.current);
    syncVideos(timeRef.current, false);
    draw();
    if (wasPlaying) void play();
  }, [draw, pause, play, syncVideos]);

  // Redraw whenever the project changes while paused.
  useEffect(() => { if (!clock.current) { syncVideos(timeRef.current, false); draw(); } }, [project, draw, syncVideos]);
  // Restart audio when the project changes during playback (edits while playing).
  useEffect(() => { if (clock.current) { void play(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project?.tracks]);

  return { canvasRef, time, playing, play, pause, seek, duration, toggle: () => (clock.current ? pause() : play()) };
}
