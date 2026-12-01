import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Download, Languages, Film } from 'lucide-react';
import { transcribe, translateWords, type WhisperSize } from '../lib/ai/transcribe';
import { addMedia, saveProject, type MediaItem } from '../lib/db';
import { groupWords, toSRT, toVTT } from '../lib/render/captions';
import { CAPTION_PRESETS, mediaClip, newProject, type Aspect, type Word } from '../lib/project';
import { useI18n } from '../lib/i18n';
import { downloadBlob, fmtTime, slug } from '../lib/util';
import { PageHeader, FileDrop, Segmented, Progress, ErrorText, aiProgressLabel, MediaPicker, Notice } from '../components/ui';
import { getMediaBlob } from '../lib/db';

export default function Subtitles() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [picker, setPicker] = useState(false);
  const [language, setLanguage] = useState<'auto' | 'es' | 'en'>('auto');
  const [size, setSize] = useState<WhisperSize>('base');
  const [words, setWords] = useState<Word[]>([]);
  const [perLine, setPerLine] = useState(6);
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<keyof typeof CAPTION_PRESETS>('bold');
  const groups = useMemo(() => groupWords(words, perLine, 48), [words, perLine]);
  const detectLang = (): 'es' | 'en' => language !== 'auto' ? language : /\b(el|la|que|de|y|los|es)\b/i.test(words.slice(0, 60).map((w) => w.text).join(' ')) ? 'es' : 'en';

  async function run() {
    if (!media) return;
    setError(null);
    try {
      const blob = await getMediaBlob(media.id);
      if (!blob) throw new Error('Archivo no encontrado');
      setBusy(t('Transcribiendo…', 'Transcribing…'));
      const r = await transcribe(blob, { size, language, onProgress: (p) => { setBusy(aiProgressLabel(p, t)); setProg(p.stage === 'download' && p.total ? p.loaded / p.total : null); } });
      setWords(r.words);
      if (!r.words.length) setError(t('No se detectó voz.', 'No speech detected.'));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); setProg(null); }
  }
  async function translate() {
    const from = detectLang(), to = from === 'es' ? 'en' : 'es';
    setError(null); setBusy(t('Traduciendo…', 'Translating…'));
    try { setWords(await translateWords(words, from, to, groups, (p) => setBusy(aiProgressLabel(p, t)))); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  const editLine = (i: number, text: string) => {
    const g = groups[i];
    const toks = text.split(/\s+/).filter(Boolean);
    const span = g.end - g.start;
    const nw = toks.map((w, k) => ({ text: w, start: g.start + (span * k) / toks.length, end: g.start + (span * (k + 1)) / toks.length }));
    setWords((ws) => [...ws.filter((w) => !g.words.includes(w)), ...nw].sort((a, b) => a.start - b.start));
  };
  const retime = (i: number, field: 'start' | 'end', v: number) => {
    const g = groups[i];
    const s = field === 'start' ? v : g.start, e = field === 'end' ? v : g.end;
    if (e <= s) return;
    const n = g.words.length;
    setWords((ws) => ws.map((w) => { const k = g.words.indexOf(w); return k < 0 ? w : { ...w, start: s + ((e - s) * k) / n, end: s + ((e - s) * (k + 1)) / n }; }));
  };
  async function burnIn() {
    if (!media) return;
    const aspect: Aspect = media.width && media.height ? (media.width > media.height * 1.2 ? '16:9' : media.height > media.width * 1.2 ? '9:16' : '1:1') : '9:16';
    const p = newProject(`${t('Subtítulos', 'Captions')} — ${media.name}`, aspect);
    if (media.kind === 'video') p.tracks[0].clips.push(mediaClip('video', media.id, 0, media.duration ?? 10, { fit: 'contain' }));
    else p.tracks[2].clips.push(mediaClip('audio', media.id, 0, media.duration ?? 10));
    p.captions = { enabled: true, words, style: { ...p.captions.style, ...CAPTION_PRESETS[preset], preset, y: aspect === '16:9' ? 0.85 : 0.72 } };
    await saveProject(p);
    nav(`/editor/${p.id}`);
  }
  const base = slug(media?.name ?? 'subtitulos');

  return (
    <div>
      <PageHeader title={t('Subtítulos automáticos', 'Automatic subtitles')} desc={t('Reconocimiento de voz con Whisper, sincronización palabra por palabra, corrección manual, traducción y exportación.', 'Whisper speech recognition, word-by-word sync, manual correction, translation and export.')} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="card space-y-4 p-5">
          <FileDrop accept="video/*,audio/*" label={t('Sube un video o audio', 'Upload a video or audio')} onFiles={async (f) => { setMedia(await addMedia(f[0], f[0].name, 'upload')); setWords([]); }} />
          <button className="btn-ghost btn-sm" onClick={() => setPicker(true)}>{t('Elegir de mi biblioteca', 'Choose from my library')}</button>
          {media && <p className="text-xs text-muted">{media.name} · {fmtTime(media.duration ?? 0)}</p>}
          <div className="flex flex-wrap gap-3">
            <Segmented value={language} onChange={setLanguage} options={[{ value: 'auto', label: 'Auto' }, { value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />
            <Segmented value={size} onChange={setSize} options={[{ value: 'tiny', label: t('Rápido', 'Fast') }, { value: 'base', label: t('Preciso', 'Accurate') }]} />
          </div>
          <button className="btn-primary" onClick={run} disabled={!media || !!busy}><Sparkles className="size-4" />{t('Generar subtítulos', 'Generate subtitles')}</button>
          {busy && <Progress value={prog} label={busy} />}
          <ErrorText error={error} />
          {words.length > 0 && (
            <div className="space-y-3 border-t border-line pt-4">
              <div><span className="label">{t('Estilo para el video', 'Style for the video')}</span><div className="flex flex-wrap gap-1.5">{Object.keys(CAPTION_PRESETS).map((k) => <button key={k} className={`chip ${preset === k ? 'chip-on' : ''}`} onClick={() => setPreset(k as keyof typeof CAPTION_PRESETS)}>{k}</button>)}</div></div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(new Blob([toSRT(groups)], { type: 'text/plain' }), `${base}.srt`)}><Download className="size-3.5" />SRT</button>
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(new Blob([toVTT(groups)], { type: 'text/vtt' }), `${base}.vtt`)}><Download className="size-3.5" />VTT</button>
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(new Blob([groups.map((g) => g.words.map((w) => w.text).join(' ')).join('\n')], { type: 'text/plain' }), `${base}.txt`)}><Download className="size-3.5" />TXT</button>
                <button className="btn-ghost btn-sm" onClick={translate} disabled={!!busy}><Languages className="size-3.5" />{detectLang() === 'es' ? 'ES → EN' : 'EN → ES'}</button>
                <button className="btn-primary btn-sm" onClick={burnIn}><Film className="size-3.5" />{t('Añadir al video (editor)', 'Burn into video (editor)')}</button>
              </div>
              <Notice>{t('“Añadir al video” abre el editor con subtítulos animados; desde allí exportas el MP4.', '“Burn into video” opens the editor with animated captions; export the MP4 from there.')}</Notice>
            </div>
          )}
        </div>
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">{t('Corrección manual', 'Manual correction')}</h2>
            <label className="flex items-center gap-2 text-xs text-muted">{t('Palabras por línea', 'Words per line')}<input type="number" min={1} max={14} className="input w-16 py-1" value={perLine} onChange={(e) => setPerLine(Number(e.target.value) || 6)} /></label>
          </div>
          {!groups.length && <p className="py-12 text-center text-sm text-muted">{t('Los subtítulos aparecerán aquí para que los corrijas.', 'Subtitles will appear here for you to correct.')}</p>}
          <div className="max-h-[65vh] space-y-2 overflow-y-auto">
            {groups.map((g, i) => (
              <div key={`${i}-${g.start.toFixed(2)}`} className="flex gap-2">
                <div className="flex w-20 shrink-0 flex-col gap-1">
                  <input type="number" step={0.1} className="input px-1.5 py-1 text-[11px]" defaultValue={g.start.toFixed(2)} onBlur={(e) => retime(i, 'start', Number(e.target.value))} />
                  <input type="number" step={0.1} className="input px-1.5 py-1 text-[11px]" defaultValue={g.end.toFixed(2)} onBlur={(e) => retime(i, 'end', Number(e.target.value))} />
                </div>
                <textarea className="input min-h-14 text-sm" defaultValue={g.words.map((w) => w.text).join(' ')} onBlur={(e) => editLine(i, e.target.value)} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <MediaPicker open={picker} onClose={() => setPicker(false)} kinds={['video', 'audio']} onPick={(m) => { setMedia(m); setWords([]); }} />
    </div>
  );
}
