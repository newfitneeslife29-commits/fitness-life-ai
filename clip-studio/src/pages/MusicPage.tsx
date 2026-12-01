import { useState } from 'react';
import { Music, Download, Save, Play, Shuffle } from 'lucide-react';
import { composeMusic, MOODS, type Mood } from '../lib/audio/music';
import { SFX, makeSfx, type SfxId } from '../lib/audio/sfx';
import { audioBufferToWav } from '../lib/audio/wav';
import { addMedia } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { downloadBlob } from '../lib/util';
import { PageHeader, Segmented, Slider, Notice, Progress } from '../components/ui';

interface Result { blob: Blob; url: string; name: string; saved?: boolean }

export default function MusicPage() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<'music' | 'sfx'>('music');
  const [mood, setMood] = useState<Mood>('motivation');
  const [duration, setDuration] = useState(30);
  const [intensity, setIntensity] = useState(0.6);
  const [style, setStyle] = useState<'soft' | 'standard' | 'bold'>('standard');
  const [tempo, setTempo] = useState(0);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [sfxOpts, setSfxOpts] = useState({ intensity: 0.8, pitch: 1 });

  const push = (blob: Blob, name: string) => setResults((r) => [{ blob, url: URL.createObjectURL(blob), name }, ...r].slice(0, 12));

  async function genMusic() {
    setBusy(true);
    try {
      const buf = await composeMusic({ mood, duration, intensity, seed, style, tempo: tempo || undefined });
      push(audioBufferToWav(buf), `${MOODS.find((m) => m.id === mood)![lang]} · ${duration}s · #${seed}`);
      setSeed(Math.floor(Math.random() * 1e6));
    } finally { setBusy(false); }
  }
  async function genSfx(id: SfxId, play = false) {
    const buf = await makeSfx(id, sfxOpts);
    const blob = audioBufferToWav(buf);
    if (play) { new Audio(URL.createObjectURL(blob)).play().catch(() => {}); return; }
    push(blob, SFX.find((s) => s.id === id)![lang]);
  }

  return (
    <div>
      <PageHeader title={t('Música y efectos de sonido', 'Music & sound effects')} desc={t('Música original compuesta nota por nota en tu dispositivo y efectos sintetizados. Sin muestras de canciones: puedes usarla y publicarla comercialmente.', 'Original music composed note by note on your device, and synthesised effects. No song samples: you can use and publish it commercially.')}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'music', label: t('Música', 'Music') }, { value: 'sfx', label: t('Efectos', 'Effects') }]} />
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        {tab === 'music' ? (
          <div className="card space-y-5 p-5">
            <div><span className="label">{t('Categoría', 'Category')}</span><div className="flex flex-wrap gap-1.5">{MOODS.map((m) => <button key={m.id} onClick={() => setMood(m.id)} className={`chip ${mood === m.id ? 'chip-on' : ''}`}>{m[lang]}</button>)}</div></div>
            <Slider label={t('Duración', 'Length')} value={duration} min={5} max={240} step={5} onChange={setDuration} format={(v) => `${v} s`} />
            <Slider label={t('Intensidad', 'Intensity')} value={intensity} min={0} max={1} onChange={setIntensity} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label={t('Tempo (0 = automático)', 'Tempo (0 = auto)')} value={tempo} min={0} max={160} step={2} onChange={setTempo} format={(v) => (v ? `${v} BPM` : 'auto')} />
            <div><span className="label">{t('Estilo', 'Style')}</span><Segmented value={style} onChange={setStyle} options={[{ value: 'soft', label: t('Suave', 'Soft') }, { value: 'standard', label: t('Normal', 'Standard') }, { value: 'bold', label: t('Potente', 'Bold') }]} /></div>
            <div className="flex items-center gap-2">
              <button className="btn-primary" onClick={genMusic} disabled={busy}><Music className="size-4" />{t('Componer', 'Compose')}</button>
              <button className="btn-ghost" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}><Shuffle className="size-4" />#{seed}</button>
            </div>
            {busy && <Progress value={null} label={t('Componiendo…', 'Composing…')} />}
            <Notice>{t('Cada número (#) da una composición distinta; el mismo número repite la misma pieza.', 'Each number (#) gives a different piece; the same number repeats it.')}</Notice>
          </div>
        ) : (
          <div className="card space-y-5 p-5">
            <div className="grid grid-cols-2 gap-4">
              <Slider label={t('Intensidad', 'Intensity')} value={sfxOpts.intensity} min={0.1} max={1} onChange={(intensity) => setSfxOpts({ ...sfxOpts, intensity })} />
              <Slider label={t('Tono', 'Pitch')} value={sfxOpts.pitch} min={0.5} max={2} onChange={(pitch) => setSfxOpts({ ...sfxOpts, pitch })} format={(v) => `${v.toFixed(2)}×`} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {SFX.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-xl border border-line bg-panel2 px-3 py-2">
                  <span className="text-sm">{s[lang]}</span>
                  <span className="flex gap-1">
                    <button className="btn-ghost btn-sm" onClick={() => genSfx(s.id, true)} aria-label="play"><Play className="size-3.5" /></button>
                    <button className="btn-ghost btn-sm" onClick={() => genSfx(s.id)}>+</button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="card space-y-3 p-5">
          <h2 className="font-bold">{t('Resultados', 'Results')}</h2>
          {!results.length && <p className="text-sm text-muted">{t('Lo que generes aparecerá aquí. Guárdalo en tu biblioteca para usarlo en el editor.', 'What you generate shows up here. Save it to your library to use it in the editor.')}</p>}
          {results.map((r, i) => (
            <div key={r.url} className="space-y-2 rounded-xl bg-panel2 p-3">
              <div className="text-sm font-medium">{r.name}</div>
              <audio src={r.url} controls className="w-full" />
              <div className="flex gap-2">
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(r.blob, `${r.name.replace(/[^\w]+/g, '-')}.wav`)}><Download className="size-3.5" />WAV</button>
                <button className="btn-ghost btn-sm" disabled={r.saved} onClick={async () => { await addMedia(r.blob, r.name, tab === 'music' ? 'music' : 'sfx'); setResults((x) => x.map((y, j) => (j === i ? { ...y, saved: true } : y))); }}><Save className="size-3.5" />{r.saved ? t('Guardado', 'Saved') : t('Biblioteca', 'Library')}</button>
              </div>
            </div>
          ))}
          <p className="text-[11px] text-muted">{t('Licencia: la música y los efectos que generas son tuyos, sin atribución obligatoria.', 'License: the music and effects you generate are yours, no attribution required.')}</p>
        </div>
      </div>
    </div>
  );
}
