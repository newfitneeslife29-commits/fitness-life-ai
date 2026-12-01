import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, Scissors, Sparkles, Film, Download, FolderOpen, Play } from 'lucide-react';
import { transcribe, type WhisperSize } from '../lib/ai/transcribe';
import { findHighlights, type Highlight } from '../lib/ai/highlights';
import { rmsEnvelope } from '../lib/audio/wav';
import { addMedia, getMediaBlob, mediaUrl, type MediaItem } from '../lib/db';
import { buildClipProject, fetchMediaUrl, isPlatformUrl, type ClipOptions } from '../lib/clipProject';
import { exportProject } from '../lib/render/export';
import { CAPTION_PRESETS, type Aspect, type Project, type Word } from '../lib/project';
import { useI18n } from '../lib/i18n';
import { downloadBlob, fmtTime, slug } from '../lib/util';
import { PageHeader, FileDrop, Progress, ErrorText, Notice, Segmented, MediaPicker, Modal, aiProgressLabel } from '../components/ui';
import { ExportPanel } from '../components/ExportPanel';
import { Preview } from '../components/Preview';

const REASON: Record<string, [string, string]> = {
  hook: ['Gancho fuerte', 'Strong hook'], question: ['Pregunta', 'Question'], exclaim: ['Exclamación', 'Exclamation'], emotion: ['Emoción', 'Emotion'],
  funny: ['Divertido', 'Funny'], numbers: ['Datos', 'Facts'], fast: ['Ritmo rápido', 'Fast pace'], loud: ['Momento intenso', 'Intense moment'],
};

export default function Clips() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [rights, setRights] = useState(false);
  const [picker, setPicker] = useState(false);
  const [language, setLanguage] = useState<'auto' | 'es' | 'en'>('auto');
  const [size, setSize] = useState<WhisperSize>('base');
  const [count, setCount] = useState(5);
  const [target, setTarget] = useState(30);
  const [opts, setOpts] = useState<ClipOptions>({ aspect: '9:16', removeSilence: true, faceTrack: true, captions: 'bold', titleOverlay: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState<Word[]>([]);
  const [clips, setClips] = useState<Highlight[]>([]);
  const [built, setBuilt] = useState<Record<number, Project>>({});
  const [exporting, setExporting] = useState<Project | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);

  useEffect(() => { if (media) mediaUrl(media.id).then(setSrcUrl); }, [media]);

  async function importFile(f: File) {
    setError(null); setBusy(t('Importando archivo…', 'Importing file…'));
    try { setMedia(await addMedia(f, f.name, 'upload')); setClips([]); setWords([]); setBuilt({}); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  async function importUrl() {
    setError(null);
    if (!rights) { setError(t('Confirma que tienes derechos o autorización sobre este video.', 'Confirm you own or are authorised to use this video.')); return; }
    if (isPlatformUrl(url)) {
      setError(t('Las plataformas como YouTube, TikTok o Instagram no permiten descargar sus videos desde otras webs, y esta herramienta no se salta esas protecciones. Si el video es tuyo, descárgalo desde la plataforma (p. ej. YouTube Studio → Descargar, o “Guardar video” en TikTok) y súbelo aquí.', 'Platforms like YouTube, TikTok or Instagram don’t allow downloading their videos from other sites, and this tool doesn’t bypass those protections. If the video is yours, download it from the platform (e.g. YouTube Studio → Download, or “Save video” on TikTok) and upload it here.'));
      return;
    }
    setBusy(t('Descargando video…', 'Downloading video…'));
    try {
      const blob = await fetchMediaUrl(url, setProg);
      const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'video');
      setMedia(await addMedia(blob, name, 'url', { credit: url })); setClips([]); setWords([]); setBuilt({});
    } catch (e) {
      const m = (e as Error).message;
      setError(m === 'not-media'
        ? t('Ese enlace no es un archivo de video o audio directo (.mp4, .webm, .mp3…).', 'That link is not a direct video or audio file (.mp4, .webm, .mp3…).')
        : t('No se pudo descargar. El servidor debe permitir descargas desde el navegador (CORS). Si es tu archivo, descárgalo y súbelo.', 'Could not download. The server must allow browser downloads (CORS). If it’s your file, download it and upload it.'));
    } finally { setBusy(null); setProg(null); }
  }

  async function analyze() {
    if (!media) return;
    setError(null); setClips([]); setBuilt({});
    try {
      const blob = await getMediaBlob(media.id);
      if (!blob) throw new Error('Archivo no encontrado');
      setBusy(t('Transcribiendo con Whisper…', 'Transcribing with Whisper…')); setProg(null);
      const res = await transcribe(blob, { size, language, onProgress: (p) => { setBusy(p.stage === 'running' ? t('Transcribiendo con Whisper… (puede tardar unos minutos)', 'Transcribing with Whisper… (may take a few minutes)') : aiProgressLabel(p, t)); setProg(p.stage === 'download' && p.total ? p.loaded / p.total : null); } });
      if (!res.words.length) throw new Error(t('No se detectó voz en el archivo.', 'No speech was detected in the file.'));
      setWords(res.words);
      setBusy(t('Buscando los mejores momentos…', 'Finding the best moments…'));
      const env = rmsEnvelope(res.samples, 16000, 0.25);
      const hl = findHighlights(res.words, { count, target, energy: { env, win: 0.25 } });
      setClips(hl);
      if (!hl.length) setError(t('El video es demasiado corto para la duración elegida. Prueba clips más cortos.', 'The video is too short for the chosen length. Try shorter clips.'));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); setProg(null); }
  }

  function playRange(h: Highlight) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = h.start; stopAt.current = h.end; v.play().catch(() => {});
  }

  async function prepare(i: number): Promise<Project | null> {
    if (!media) return null;
    if (built[i]) return built[i];
    setBusy(t(`Preparando clip ${i + 1}…`, `Preparing clip ${i + 1}…`)); setProg(null);
    try {
      const p = await buildClipProject(media, words, clips[i], opts, (s, v) => { setBusy(s === 'faces' ? t('Siguiendo el rostro de quien habla…', 'Tracking the speaker’s face…') : s); setProg(v); });
      setBuilt((b) => ({ ...b, [i]: p }));
      return p;
    } catch (e) { setError((e as Error).message); return null; } finally { setBusy(null); setProg(null); }
  }

  async function exportAll() {
    for (let i = 0; i < clips.length; i++) {
      const p = await prepare(i);
      if (!p) return;
      setBusy(t(`Exportando clip ${i + 1} de ${clips.length}…`, `Exporting clip ${i + 1} of ${clips.length}…`));
      try {
        const blob = await exportProject(p, { resolution: 1080, quality: 'high', onProgress: (v) => setProg(v) });
        downloadBlob(blob, `clip-${i + 1}-${slug(p.name)}.mp4`);
      } catch (e) { setError((e as Error).message); break; }
    }
    setBusy(null); setProg(null);
  }

  const setClip = (i: number, p: Partial<Highlight>) => { setClips((c) => c.map((x, j) => (j === i ? { ...x, ...p } : x))); setBuilt((b) => { const n = { ...b }; delete n[i]; return n; }); };

  return (
    <div>
      <PageHeader title={t('Convertir videos en clips', 'Turn videos into clips')} desc={t('Sube un video largo (o pega un enlace directo a tu archivo): la IA lo transcribe, encuentra los mejores momentos y crea clips verticales con subtítulos animados.', 'Upload a long video (or paste a direct link to your file): AI transcribes it, finds the best moments and makes vertical clips with animated captions.')} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="card space-y-4 p-5">
          <h2 className="font-bold">1. {t('Video de origen', 'Source video')}</h2>
          <FileDrop accept="video/*,audio/*" label={t('Sube tu video o audio (MP4, MOV, WebM, MP3…)', 'Upload your video or audio (MP4, MOV, WebM, MP3…)')} onFiles={(f) => importFile(f[0])} />
          <button className="btn-ghost btn-sm" onClick={() => setPicker(true)}><FolderOpen className="size-3.5" />{t('Elegir de mi biblioteca', 'Choose from my library')}</button>
          <div className="space-y-2">
            <span className="label">{t('O pega un enlace', 'Or paste a link')}</span>
            <div className="flex gap-2"><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/mi-video.mp4" /><button className="btn-ghost" onClick={importUrl} disabled={!url || !!busy}><Link2 className="size-4" /></button></div>
            <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5" checked={rights} onChange={(e) => setRights(e.target.checked)} />{t('Confirmo que el video es mío o tengo autorización para usarlo.', 'I confirm the video is mine or I’m authorised to use it.')}</label>
          </div>
          {media && srcUrl && (
            <div className="space-y-2">
              {media.kind === 'video'
                ? <video ref={videoRef} src={srcUrl} controls playsInline className="max-h-72 w-full rounded-xl bg-black" onTimeUpdate={(e) => { if (stopAt.current !== null && e.currentTarget.currentTime >= stopAt.current) { e.currentTarget.pause(); stopAt.current = null; } }} />
                : <audio src={srcUrl} controls className="w-full" />}
              <p className="text-xs text-muted">{media.name} · {fmtTime(media.duration ?? 0)}{media.width ? ` · ${media.width}×${media.height}` : ''}</p>
            </div>
          )}
        </div>
        <div className="card space-y-4 p-5">
          <h2 className="font-bold">2. {t('Opciones', 'Options')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><span className="label">{t('Idioma del video', 'Video language')}</span><Segmented value={language} onChange={setLanguage} options={[{ value: 'auto', label: 'Auto' }, { value: 'es', label: 'ES' }, { value: 'en', label: 'EN' }]} /></div>
            <div><span className="label">{t('Precisión', 'Accuracy')}</span><Segmented value={size} onChange={setSize} options={[{ value: 'tiny', label: t('Rápida (40 MB)', 'Fast (40 MB)') }, { value: 'base', label: t('Mejor (80 MB)', 'Better (80 MB)') }]} /></div>
            <div><span className="label">{t('Número de clips', 'Number of clips')}</span><Segmented value={count} onChange={setCount} options={[3, 5, 8, 10].map((n) => ({ value: n, label: String(n) }))} /></div>
            <div><span className="label">{t('Duración de cada clip', 'Clip length')}</span><Segmented value={target} onChange={setTarget} options={[15, 30, 45, 60].map((n) => ({ value: n, label: `${n}s` }))} /></div>
            <div><span className="label">{t('Formato', 'Format')}</span><Segmented<Aspect> value={opts.aspect} onChange={(aspect) => setOpts({ ...opts, aspect })} options={[{ value: '9:16', label: '9:16' }, { value: '1:1', label: '1:1' }, { value: '16:9', label: '16:9' }]} /></div>
            <div><span className="label">{t('Subtítulos animados', 'Animated captions')}</span>
              <select className="input" value={opts.captions} onChange={(e) => setOpts({ ...opts, captions: e.target.value as ClipOptions['captions'] })}>
                {Object.keys(CAPTION_PRESETS).map((k) => <option key={k} value={k}>{k}</option>)}<option value="off">{t('Sin subtítulos', 'None')}</option>
              </select>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.faceTrack} onChange={(e) => setOpts({ ...opts, faceTrack: e.target.checked })} />{t('Seguir automáticamente el rostro de quien habla', 'Automatically follow the speaker’s face')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.removeSilence} onChange={(e) => setOpts({ ...opts, removeSilence: e.target.checked })} />{t('Eliminar silencios', 'Remove silences')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.titleOverlay} onChange={(e) => setOpts({ ...opts, titleOverlay: e.target.checked })} />{t('Título gancho al inicio', 'Hook title at the start')}</label>
          </div>
          <button className="btn-primary w-full" onClick={analyze} disabled={!media || !!busy}><Sparkles className="size-4" />{t('Encontrar los mejores momentos', 'Find the best moments')}</button>
          {busy && <Progress value={prog} label={busy} />}
          <ErrorText error={error} />
          <Notice>{t('Todo se procesa en tu dispositivo: tu video no se sube a ningún servidor. Un video de 10 min tarda unos minutos en transcribirse (más rápido en computadora con WebGPU).', 'Everything runs on your device: your video is never uploaded. A 10-min video takes a few minutes to transcribe (faster on a computer with WebGPU).')}</Notice>
        </div>
      </div>

      {clips.length > 0 && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">{clips.length} {t('clips encontrados', 'clips found')}</h2>
            <button className="btn-primary" onClick={exportAll} disabled={!!busy}><Download className="size-4" />{t('Exportar todos', 'Export all')}</button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {clips.map((h, i) => (
              <div key={i} className="card space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-muted">Clip {i + 1} · {fmtTime(h.start)}–{fmtTime(h.end)} · {Math.round(h.end - h.start)} s</div>
                    <h3 className="mt-1 font-semibold leading-snug">{h.title}</h3>
                  </div>
                  <div className="shrink-0 rounded-xl bg-brand/15 px-2.5 py-1 text-sm font-bold text-brand">{h.score}</div>
                </div>
                <div className="flex flex-wrap gap-1">{h.reasons.map((r) => <span key={r} className="rounded-full bg-panel2 px-2 py-0.5 text-[11px] text-muted">{REASON[r]?.[lang === 'es' ? 0 : 1] ?? r}</span>)}</div>
                <p className="line-clamp-3 text-xs text-muted">{h.text}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-muted">{t('Inicio (s)', 'Start (s)')}<input type="number" step={0.5} className="input mt-1" value={h.start.toFixed(1)} onChange={(e) => setClip(i, { start: Math.max(0, Number(e.target.value)) })} /></label>
                  <label className="text-[11px] text-muted">{t('Fin (s)', 'End (s)')}<input type="number" step={0.5} className="input mt-1" value={h.end.toFixed(1)} onChange={(e) => setClip(i, { end: Math.max(h.start + 1, Number(e.target.value)) })} /></label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {media?.kind === 'video' && <button className="btn-ghost btn-sm" onClick={() => playRange(h)}><Play className="size-3.5" />{t('Ver momento', 'Watch')}</button>}
                  <button className="btn-primary btn-sm" disabled={!!busy} onClick={async () => { const p = await prepare(i); if (p) setExporting(p); }}><Scissors className="size-3.5" />{t('Crear clip', 'Make clip')}</button>
                  <button className="btn-ghost btn-sm" disabled={!!busy} onClick={async () => { const p = await prepare(i); if (p) nav(`/editor/${p.id}`); }}><Film className="size-3.5" />{t('Editar', 'Edit')}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <MediaPicker open={picker} onClose={() => setPicker(false)} kinds={['video', 'audio']} onPick={(m) => { setMedia(m); setClips([]); setWords([]); setBuilt({}); }} />
      <Modal open={!!exporting} onClose={() => setExporting(null)} title={exporting?.name ?? ''} wide>
        {exporting && <div className="grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]"><Preview project={exporting} maxH="55vh" /><ExportPanel project={exporting} /></div>}
      </Modal>
    </div>
  );
}
