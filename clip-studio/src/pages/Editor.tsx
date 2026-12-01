import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Undo2, Redo2, Scissors, Trash2, Copy, Download, Film, Plus, Type, Music, Captions as CaptionsIcon, Palette, Smile, Loader2 } from 'lucide-react';
import { useProject } from '../lib/useProject';
import { usePlayer } from '../lib/player';
import { CAPTION_PRESETS, clipEnd, mediaClip, splitClip, textClip, type Aspect, type Clip, type Project } from '../lib/project';
import { addMedia, type MediaItem } from '../lib/db';
import { mixProjectAudio } from '../lib/render/audio';
import { audioBufferToWav } from '../lib/audio/wav';
import { transcribe } from '../lib/ai/transcribe';
import { composeMusic, MOODS, type Mood } from '../lib/audio/music';
import { SFX, makeSfx } from '../lib/audio/sfx';
import { groupWords, toSRT } from '../lib/render/captions';
import { useI18n } from '../lib/i18n';
import { downloadBlob, slug, uid } from '../lib/util';
import { PlayerView } from '../components/Preview';
import { Timeline } from '../components/Timeline';
import { Inspector } from '../components/Inspector';
import { ExportPanel } from '../components/ExportPanel';
import { Modal, useMediaLibrary, MediaThumb, FileDrop, Segmented, Slider, Progress, ErrorText, aiProgressLabel } from '../components/ui';

const STICKERS = ['🔥', '😂', '😱', '❤️', '👍', '💯', '⭐', '🚀', '💪', '🤯', '👀', '✅', '❌', '⚠️', '💰', '🎉', '👉', '👇', '🙌', '😍', '🤔', '💀', '🏆', '⚡'];
type Tab = 'media' | 'text' | 'stickers' | 'audio' | 'captions' | 'bg';

export default function Editor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t, lang } = useI18n();
  const { project, missing, update, checkpoint, undo, redo, canUndo, canRedo, saved } = useProject(id);
  const player = usePlayer(project, 720);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('media');
  const [exportOpen, setExportOpen] = useState(false);

  const selClip = useMemo(() => project?.tracks.flatMap((tr) => tr.clips).find((c) => c.id === selected) ?? null, [project, selected]);

  const updateClip = useCallback((c: Clip, history = false) => update((p) => ({ ...p, tracks: p.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === c.id ? c : x)) })) }), history), [update]);

  const split = useCallback(() => {
    if (!project) return;
    const tr = project.tracks.find((x) => x.clips.some((c) => c.id === selected)) ?? project.tracks.find((x) => x.clips.some((c) => player.time > c.start && player.time < clipEnd(c)));
    if (!tr) return;
    const c = tr.clips.find((x) => x.id === selected) ?? tr.clips.find((x) => player.time > x.start && player.time < clipEnd(x));
    if (c) update((p) => ({ ...p, tracks: p.tracks.map((x) => (x.id === tr.id ? splitClip(x, c.id, player.time) : x)) }));
  }, [project, selected, player.time, update]);
  const remove = useCallback(() => { if (selected) { update((p) => ({ ...p, tracks: p.tracks.map((tr) => ({ ...tr, clips: tr.clips.filter((c) => c.id !== selected) })) })); setSelected(null); } }, [selected, update]);
  const duplicate = () => {
    if (!selClip) return;
    update((p) => ({ ...p, tracks: p.tracks.map((tr) => (tr.clips.some((c) => c.id === selClip.id) ? { ...tr, clips: [...tr.clips, { ...structuredClone(selClip), id: uid(), start: clipEnd(selClip) }] } : tr)) }));
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 's' || e.key === 'S') split();
      else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [player, undo, redo, split, remove]);

  // Small thumbnail for the projects list.
  useEffect(() => {
    if (!project || project.thumb || !player.canvasRef.current) return;
    const h = setTimeout(() => {
      const c = player.canvasRef.current;
      if (!c || !c.width) return;
      const s = document.createElement('canvas'); const k = 240 / Math.max(c.width, c.height);
      s.width = c.width * k; s.height = c.height * k;
      s.getContext('2d')!.drawImage(c, 0, 0, s.width, s.height);
      update((p) => ({ ...p, thumb: s.toDataURL('image/jpeg', 0.7) }), false);
    }, 2500);
    return () => clearTimeout(h);
  }, [project, player.canvasRef, update]);

  if (missing) return <div className="flex h-screen flex-col items-center justify-center gap-3 text-sm text-muted">{t('Este proyecto no existe en este dispositivo.', 'This project does not exist on this device.')}<button className="btn-primary" onClick={() => nav('/projects')}>{t('Mis proyectos', 'My projects')}</button></div>;
  if (!project) return <div className="flex h-screen items-center justify-center"><Loader2 className="size-6 animate-spin text-brand" /></div>;

  const addMediaToTimeline = (m: MediaItem) => {
    const kind = m.kind === 'audio' ? 'audio' : 'video';
    update((p) => {
      const tracks = p.tracks.map((x) => ({ ...x }));
      let tr = tracks.find((x) => x.kind === kind && (kind === 'video' || x.name !== 'Música'));
      if (!tr) { tr = { id: uid(), kind, name: kind, clips: [] }; tracks.push(tr); }
      const end = tr.clips.reduce((a, c) => Math.max(a, clipEnd(c)), 0);
      const start = kind === 'audio' ? player.time : end;
      const dur = m.kind === 'image' ? 4 : m.duration || 5;
      const clip = mediaClip(m.kind === 'video' ? 'video' : m.kind === 'image' ? 'image' : 'audio', m.id, start, dur, m.kind === 'image' ? { kenBurns: { from: { x: 0.5, y: 0.5, scale: 1 }, to: { x: 0.5, y: 0.5, scale: 1.12 } } } : {});
      tr.clips = [...tr.clips, clip];
      setSelected(clip.id);
      return { ...p, tracks };
    });
  };
  const addText = (text: string, extra: Partial<Parameters<typeof textClip>[3]> = {}) => update((p) => {
    const tracks = p.tracks.map((x) => ({ ...x }));
    let tr = tracks.find((x) => x.kind === 'text');
    if (!tr) { tr = { id: uid(), kind: 'text', name: t('Texto', 'Text'), clips: [] }; tracks.unshift(tr); }
    const c = textClip(text, player.time, 3, extra);
    tr.clips = [...tr.clips, c];
    setSelected(c.id);
    return { ...p, tracks };
  });

  const tabs: { id: Tab; icon: typeof Plus; label: string }[] = [
    { id: 'media', icon: Plus, label: t('Medios', 'Media') }, { id: 'text', icon: Type, label: t('Texto', 'Text') }, { id: 'stickers', icon: Smile, label: 'Stickers' },
    { id: 'audio', icon: Music, label: 'Audio' }, { id: 'captions', icon: CaptionsIcon, label: t('Subtítulos', 'Captions') }, { id: 'bg', icon: Palette, label: t('Fondo', 'Background') },
  ];

  return (
    <div className="flex min-h-screen flex-col lg:h-screen">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <button className="btn-ghost btn-sm" onClick={() => nav('/projects')}><ArrowLeft className="size-4" /></button>
        <input className="input max-w-56 py-1.5" value={project.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }), false)} />
        <select className="input w-auto py-1.5" value={project.aspect} onChange={(e) => update((p) => ({ ...p, aspect: e.target.value as Aspect }))}>
          <option value="9:16">9:16</option><option value="16:9">16:9</option><option value="1:1">1:1</option>
        </select>
        <span className="text-[11px] text-muted">{saved === 'saving' ? t('Guardando…', 'Saving…') : saved === 'saved' ? t('Guardado ✓', 'Saved ✓') : ''}</span>
        <div className="ml-auto flex gap-1.5">
          <button className="btn-ghost btn-sm" disabled={!canUndo} onClick={undo} title="Ctrl+Z"><Undo2 className="size-4" /></button>
          <button className="btn-ghost btn-sm" disabled={!canRedo} onClick={redo} title="Ctrl+Y"><Redo2 className="size-4" /></button>
          <button className="btn-primary btn-sm" onClick={() => { player.pause(); setExportOpen(true); }}><Film className="size-4" />{t('Exportar', 'Export')}</button>
        </div>
      </header>
      <div className="grid flex-1 gap-0 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)_300px]">
        <aside className="order-2 border-line lg:order-1 lg:overflow-y-auto lg:border-r">
          <div className="flex overflow-x-auto border-b border-line">
            {tabs.map((x) => <button key={x.id} onClick={() => setTab(x.id)} className={`flex shrink-0 flex-col items-center gap-0.5 px-3 py-2 text-[10px] ${tab === x.id ? 'text-brand' : 'text-muted'}`}><x.icon className="size-4" />{x.label}</button>)}
          </div>
          <div className="p-3">
            {tab === 'media' && <MediaTab onAdd={addMediaToTimeline} />}
            {tab === 'text' && (
              <div className="space-y-2">
                <button className="btn-ghost w-full" onClick={() => addText(t('Tu título aquí', 'Your title here'), { size: 96, y: 0.2 })}>{t('Título', 'Title')}</button>
                <button className="btn-ghost w-full" onClick={() => addText(t('Subtítulo', 'Subtitle'), { size: 56, y: 0.3, weight: 600, strokeWidth: 0, shadow: true })}>{t('Subtítulo', 'Subtitle')}</button>
                <button className="btn-ghost w-full" onClick={() => addText(t('¡Sígueme!', 'Follow me!'), { size: 64, y: 0.85, bg: '#ffb066', color: '#0a0a0a', strokeWidth: 0 })}>{t('Llamada a la acción', 'Call to action')}</button>
                <button className="btn-ghost w-full" onClick={() => addText(t('Escribiendo…', 'Typing…'), { size: 60, anim: 'typewriter', font: 'Courier New' })}>{t('Máquina de escribir', 'Typewriter')}</button>
              </div>
            )}
            {tab === 'stickers' && <div className="grid grid-cols-6 gap-1">{STICKERS.map((s) => <button key={s} className="rounded-lg p-1.5 text-2xl hover:bg-panel2" onClick={() => addText(s, { size: 160, strokeWidth: 0, shadow: false, y: 0.4 })}>{s}</button>)}</div>}
            {tab === 'audio' && <AudioTab project={project} time={player.time} onAdd={(m) => { addMediaToTimeline(m); }} lang={lang} />}
            {tab === 'captions' && <CaptionsTab project={project} update={update} />}
            {tab === 'bg' && (
              <div className="space-y-3">
                <Segmented value={project.background.type} onChange={(type) => update((p) => ({ ...p, background: { ...p.background, type } }))} options={[{ value: 'color', label: t('Color', 'Color') }, { value: 'gradient', label: t('Degradado', 'Gradient') }]} />
                <div className="flex gap-2">
                  <input type="color" value={project.background.color} onChange={(e) => update((p) => ({ ...p, background: { ...p.background, color: e.target.value } }), false)} className="h-10 flex-1 rounded-lg" />
                  {project.background.type === 'gradient' && <input type="color" value={project.background.color2} onChange={(e) => update((p) => ({ ...p, background: { ...p.background, color2: e.target.value } }), false)} className="h-10 flex-1 rounded-lg" />}
                </div>
                <p className="text-[11px] text-muted">{t('Se ve detrás de los clips en modo “Ajustar” o en imagen-en-imagen.', 'Shows behind clips in “Fit” mode or picture-in-picture.')}</p>
              </div>
            )}
          </div>
        </aside>
        <section className="order-1 flex flex-col items-center justify-center bg-black/40 p-3 lg:order-2">
          <div className="w-full max-w-3xl"><PlayerView player={player} aspect={project.aspect} maxH="52vh" /></div>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            <button className="btn-ghost btn-sm" onClick={split} title="S"><Scissors className="size-3.5" />{t('Dividir', 'Split')}</button>
            <button className="btn-ghost btn-sm" disabled={!selClip} onClick={duplicate}><Copy className="size-3.5" />{t('Duplicar', 'Duplicate')}</button>
            <button className="btn-ghost btn-sm" disabled={!selClip} onClick={remove}><Trash2 className="size-3.5" />{t('Eliminar', 'Delete')}</button>
          </div>
        </section>
        <aside className="order-3 border-line p-3 lg:overflow-y-auto lg:border-l">
          {selClip ? <Inspector key={selClip.id} clip={selClip} onChange={(c, h) => { if (h) checkpoint(); updateClip(c, false); }} /> : <p className="py-8 text-center text-xs text-muted">{t('Selecciona un clip de la línea de tiempo para editarlo.', 'Select a clip on the timeline to edit it.')}</p>}
        </aside>
      </div>
      <Timeline project={project} time={player.time} selected={selected} onSelect={setSelected} onSeek={player.seek} update={update} checkpoint={checkpoint} />
      <Modal open={exportOpen} onClose={() => setExportOpen(false)} title={t('Exportar video', 'Export video')} wide><ExportPanel project={project} /></Modal>
    </div>
  );
}

function MediaTab({ onAdd }: { onAdd: (m: MediaItem) => void }) {
  const { t } = useI18n();
  const items = useMediaLibrary().filter((m) => m.kind !== 'model3d');
  return (
    <div className="space-y-3">
      <FileDrop accept="video/*,image/*,audio/*" multiple label={t('Subir archivos', 'Upload files')} onFiles={async (fs) => { for (const f of fs) onAdd(await addMedia(f, f.name, 'upload')); }} />
      <div className="grid grid-cols-2 gap-2">
        {items.map((m) => (
          <button key={m.id} onClick={() => onAdd(m)} className="overflow-hidden rounded-lg border border-line bg-panel2 text-left hover:border-brand" title={m.name}>
            <MediaThumb m={m} />
            <div className="truncate px-1.5 py-1 text-[10px]">{m.name}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function AudioTab({ project, onAdd, lang }: { project: Project; time: number; onAdd: (m: MediaItem) => void; lang: 'es' | 'en' }) {
  const { t } = useI18n();
  const [mood, setMood] = useState<Mood>('cinematic');
  const [busy, setBusy] = useState(false);
  const dur = Math.max(10, project.tracks.flatMap((x) => x.clips).reduce((a, c) => Math.max(a, clipEnd(c)), 0));
  return (
    <div className="space-y-4">
      <div>
        <span className="label">{t('Música para todo el video', 'Music for the whole video')}</span>
        <select className="input mb-2" value={mood} onChange={(e) => setMood(e.target.value as Mood)}>{MOODS.map((m) => <option key={m.id} value={m.id}>{m[lang]}</option>)}</select>
        <button className="btn-primary w-full" disabled={busy} onClick={async () => {
          setBusy(true);
          try { const b = await composeMusic({ mood, duration: dur, intensity: 0.6, seed: Date.now() % 1e6 }); onAdd(await addMedia(audioBufferToWav(b), `Música ${mood}`, 'music')); } finally { setBusy(false); }
        }}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Music className="size-4" />}{t('Generar y añadir', 'Generate and add')} ({Math.round(dur)} s)</button>
      </div>
      <div>
        <span className="label">{t('Efectos (se añaden en el cursor)', 'Effects (added at playhead)')}</span>
        <div className="grid grid-cols-2 gap-1.5">
          {SFX.map((s) => <button key={s.id} className="chip text-left" onClick={async () => { const b = await makeSfx(s.id); onAdd(await addMedia(audioBufferToWav(b), s[lang], 'sfx')); }}>{s[lang]}</button>)}
        </div>
      </div>
    </div>
  );
}

function CaptionsTab({ project, update }: { project: Project; update: (fn: (p: Project) => Project, history?: boolean) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = project.captions;
  const groups = useMemo(() => groupWords(c.words, c.style.wordsPerLine), [c.words, c.style.wordsPerLine]);
  const setStyle = (p: Partial<typeof c.style>, h = false) => update((pr) => ({ ...pr, captions: { ...pr.captions, style: { ...pr.captions.style, ...p } } }), h);

  async function auto() {
    setError(null); setBusy(t('Mezclando audio…', 'Mixing audio…'));
    try {
      const buf = await mixProjectAudio(project, 16000);
      if (!buf) throw new Error(t('El proyecto no tiene audio.', 'The project has no audio.'));
      const res = await transcribe(audioBufferToWav(buf), { onProgress: (p) => setBusy(aiProgressLabel(p, t)) });
      update((p) => ({ ...p, captions: { ...p.captions, enabled: true, words: res.words } }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  const editGroup = (gi: number, text: string) => {
    const g = groups[gi];
    const toks = text.split(/\s+/).filter(Boolean);
    const span = g.end - g.start;
    const newWords = toks.map((w, i) => ({ text: w, start: g.start + (span * i) / toks.length, end: g.start + (span * (i + 1)) / toks.length }));
    update((p) => ({ ...p, captions: { ...p.captions, words: [...p.captions.words.filter((w) => !g.words.includes(w)), ...newWords].sort((a, b) => a.start - b.start) } }), false);
  };
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.enabled} onChange={(e) => update((p) => ({ ...p, captions: { ...p.captions, enabled: e.target.checked } }))} />{t('Mostrar subtítulos', 'Show captions')}</label>
      <button className="btn-primary w-full" onClick={auto} disabled={!!busy}>{t('Generar desde el audio (Whisper)', 'Generate from audio (Whisper)')}</button>
      {busy && <Progress value={null} label={busy} />}
      <ErrorText error={error} />
      <div className="flex flex-wrap gap-1.5">{Object.keys(CAPTION_PRESETS).map((k) => <button key={k} className={`chip ${c.style.preset === k ? 'chip-on' : ''}`} onClick={() => setStyle({ ...CAPTION_PRESETS[k], preset: k }, true)}>{k}</button>)}</div>
      <div className="grid grid-cols-3 gap-2 text-[11px] text-muted">
        <label>{t('Texto', 'Text')}<input type="color" className="mt-1 h-8 w-full rounded" value={c.style.color} onChange={(e) => setStyle({ color: e.target.value })} /></label>
        <label>{t('Destacado', 'Highlight')}<input type="color" className="mt-1 h-8 w-full rounded" value={c.style.highlight} onChange={(e) => setStyle({ highlight: e.target.value })} /></label>
        <label>{t('Borde', 'Outline')}<input type="color" className="mt-1 h-8 w-full rounded" value={c.style.stroke || '#000000'} onChange={(e) => setStyle({ stroke: e.target.value })} /></label>
      </div>
      <Slider label={t('Tamaño', 'Size')} value={c.style.size} min={30} max={140} step={1} onChange={(size) => setStyle({ size })} />
      <Slider label={t('Posición vertical', 'Vertical position')} value={c.style.y} min={0.1} max={0.92} onChange={(y) => setStyle({ y })} />
      <Slider label={t('Palabras por línea', 'Words per line')} value={c.style.wordsPerLine} min={1} max={8} step={1} onChange={(wordsPerLine) => setStyle({ wordsPerLine })} />
      <div className="flex flex-wrap gap-2 text-xs">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={c.style.uppercase} onChange={(e) => setStyle({ uppercase: e.target.checked }, true)} />{t('Mayúsculas', 'Uppercase')}</label>
        <select className="input w-auto py-1" value={c.style.anim} onChange={(e) => setStyle({ anim: e.target.value as typeof c.style.anim }, true)}>{['none', 'pop', 'bounce', 'karaoke'].map((a) => <option key={a}>{a}</option>)}</select>
      </div>
      {groups.length > 0 && (
        <>
          <button className="btn-ghost btn-sm" onClick={() => downloadBlob(new Blob([toSRT(groups)], { type: 'text/plain' }), `${slug(project.name)}.srt`)}><Download className="size-3.5" />SRT</button>
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {groups.map((g, i) => (
              <div key={`${i}-${g.start}`} className="flex gap-2">
                <span className="w-10 shrink-0 pt-2 text-[10px] tabular-nums text-muted">{g.start.toFixed(1)}</span>
                <input className="input py-1.5 text-xs" defaultValue={g.words.map((w) => w.text).join(' ')} onBlur={(e) => editGroup(i, e.target.value)} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
