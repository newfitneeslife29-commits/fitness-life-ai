import { useRef, useState } from 'react';
import { Eye, EyeOff, Volume2, VolumeX, Plus, Trash2 } from 'lucide-react';
import type { Clip, Project, Track } from '../lib/project';
import { clipEnd, projectDuration } from '../lib/project';
import { useMediaLibrary } from './ui';
import { fmtTime, uid } from '../lib/util';
import { useI18n } from '../lib/i18n';

interface Props {
  project: Project;
  time: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onSeek: (t: number) => void;
  update: (fn: (p: Project) => Project, history?: boolean) => void;
  checkpoint: () => void;
}

const COLORS: Record<string, string> = { video: 'bg-sky-500/70 border-sky-300', image: 'bg-indigo-500/70 border-indigo-300', audio: 'bg-emerald-500/60 border-emerald-300', text: 'bg-brand/80 border-brand-soft' };

export function Timeline({ project, time, selected, onSelect, onSeek, update, checkpoint }: Props) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState(40); // px per second
  const media = useMediaLibrary();
  const scroller = useRef<HTMLDivElement>(null);
  const total = Math.max(10, projectDuration(project) + 5);
  const HEAD = 96;
  const drag = useRef<{ id: string; mode: 'move' | 'l' | 'r'; x0: number; clip: Clip; moved: boolean } | null>(null);

  const setTrack = (id: string, fn: (tr: Track) => Track, history = true) => update((p) => ({ ...p, tracks: p.tracks.map((tr) => (tr.id === id ? fn(tr) : tr)) }), history);

  function onDown(e: React.PointerEvent, c: Clip, mode: 'move' | 'l' | 'r') {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    onSelect(c.id);
    drag.current = { id: c.id, mode, x0: e.clientX, clip: structuredClone(c), moved: false };
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dt = (e.clientX - d.x0) / zoom;
    if (!d.moved) { if (Math.abs(e.clientX - d.x0) < 3) return; d.moved = true; checkpoint(); }
    const c0 = d.clip;
    update((p) => ({
      ...p,
      tracks: p.tracks.map((tr) => ({
        ...tr,
        clips: tr.clips.map((c) => {
          if (c.id !== d.id) return c;
          // Snap to the playhead and to 0.1 s.
          const snap = (v: number) => (Math.abs(v - time) < 6 / zoom ? time : Math.round(v * 10) / 10);
          if (d.mode === 'move') return { ...c, start: Math.max(0, snap(c0.start + dt)) };
          if (d.mode === 'r') return { ...c, duration: Math.max(0.2, snap(clipEnd(c0) + dt) - c0.start) };
          const ns = Math.min(clipEnd(c0) - 0.2, Math.max(0, snap(c0.start + dt)));
          const delta = ns - c0.start;
          const mc = c0.type === 'text' ? {} : { offset: Math.max(0, c0.offset + delta * c0.speed) };
          return { ...c, ...mc, start: ns, duration: c0.duration - delta } as Clip;
        }),
      })),
    }), false);
  }
  const onUp = () => { drag.current = null; };

  const seekFromEvent = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onSeek(Math.max(0, (e.clientX - r.left) / zoom));
  };

  const ticks = [];
  const step = zoom > 60 ? 1 : zoom > 25 ? 2 : zoom > 10 ? 5 : 10;
  for (let s = 0; s <= total; s += step) ticks.push(s);

  return (
    <div className="select-none border-t border-line bg-panel">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5 text-xs">
        <div className="flex gap-1.5">
          {(['video', 'audio', 'text'] as const).map((k) => (
            <button key={k} className="btn-ghost btn-sm" onClick={() => update((p) => ({ ...p, tracks: k === 'video' ? [{ id: uid(), kind: k, name: `Video ${p.tracks.filter((x) => x.kind === 'video').length + 1}`, clips: [] }, ...p.tracks] : [...p.tracks, { id: uid(), kind: k, name: k === 'audio' ? 'Audio' : t('Texto', 'Text'), clips: [] }] }))}>
              <Plus className="size-3" />{k === 'video' ? t('Pista video', 'Video track') : k === 'audio' ? t('Pista audio', 'Audio track') : t('Pista texto', 'Text track')}
            </button>
          ))}
        </div>
        <label className="flex w-32 items-center gap-2 text-muted">🔍<input type="range" min={8} max={160} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
      </div>
      <div ref={scroller} className="max-h-64 overflow-auto" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div style={{ width: HEAD + total * zoom }} className="relative">
          <div className="sticky top-0 z-20 flex h-6 bg-panel">
            <div className="sticky left-0 z-10 shrink-0 bg-panel" style={{ width: HEAD }} />
            <div className="relative flex-1 cursor-pointer border-b border-line" onPointerDown={seekFromEvent}>
              {ticks.map((s) => <span key={s} className="absolute top-0 h-full border-l border-line pl-1 text-[10px] text-muted" style={{ left: s * zoom }}>{fmtTime(s)}</span>)}
            </div>
          </div>
          {project.tracks.map((tr) => (
            <div key={tr.id} className="flex h-12 border-b border-line/60">
              <div className="sticky left-0 z-10 flex shrink-0 items-center justify-between gap-1 border-r border-line bg-panel px-2 text-[11px]" style={{ width: HEAD }}>
                <span className="truncate">{tr.name}</span>
                <span className="flex">
                  {tr.kind !== 'audio'
                    ? <button onClick={() => setTrack(tr.id, (x) => ({ ...x, hidden: !x.hidden }))} className="p-0.5 text-muted hover:text-white">{tr.hidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}</button>
                    : null}
                  {tr.kind !== 'text' && <button onClick={() => setTrack(tr.id, (x) => ({ ...x, muted: !x.muted }))} className="p-0.5 text-muted hover:text-white">{tr.muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}</button>}
                  {!tr.clips.length && <button onClick={() => update((p) => ({ ...p, tracks: p.tracks.filter((x) => x.id !== tr.id) }))} className="p-0.5 text-muted hover:text-red-300"><Trash2 className="size-3" /></button>}
                </span>
              </div>
              <div className="relative flex-1" onPointerDown={(e) => { if (e.target === e.currentTarget) { onSelect(null); seekFromEvent(e); } }}>
                {tr.clips.map((c) => {
                  const m = c.type !== 'text' ? media.find((x) => x.id === c.mediaId) : null;
                  return (
                    <div key={c.id} onPointerDown={(e) => onDown(e, c, 'move')}
                      className={`absolute top-1 bottom-1 cursor-grab overflow-hidden rounded-md border text-[10px] active:cursor-grabbing ${COLORS[c.type]} ${selected === c.id ? 'ring-2 ring-white' : 'border-transparent'}`}
                      style={{ left: c.start * zoom, width: Math.max(6, c.duration * zoom) }}>
                      {m?.thumb && c.type !== 'audio' && <img src={m.thumb} alt="" className="pointer-events-none absolute inset-0 size-full object-cover opacity-40" />}
                      <span className="pointer-events-none relative block truncate px-1.5 pt-1 font-medium text-white drop-shadow">{c.type === 'text' ? c.text : m?.name ?? c.type}</span>
                      <span onPointerDown={(e) => onDown(e, c, 'l')} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/30" />
                      <span onPointerDown={(e) => onDown(e, c, 'r')} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/30" />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {project.captions.enabled && project.captions.words.length > 0 && (
            <div className="flex h-7 border-b border-line/60">
              <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-panel px-2 text-[11px] text-muted" style={{ width: HEAD }}>{t('Subtítulos', 'Captions')}</div>
              <div className="relative flex-1">
                {project.captions.words.map((w, i) => <span key={i} className="absolute top-1.5 h-4 rounded-sm bg-white/15" style={{ left: w.start * zoom, width: Math.max(2, (w.end - w.start) * zoom - 1) }} />)}
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-0 top-0 z-30 w-px bg-brand" style={{ left: HEAD + time * zoom }}><span className="absolute -left-1.5 top-0 size-3 rounded-full bg-brand" /></div>
        </div>
      </div>
    </div>
  );
}
