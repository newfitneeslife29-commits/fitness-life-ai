import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, TrendingUp, FileText, Copy, Clapperboard } from 'lucide-react';
import { CATEGORIES, aiIdeas, templateIdeas, type Category, type Idea } from '../lib/ai/ideas';
import { getLlmSettings } from '../lib/ai/llm';
import { hackerNewsTrends, wikipediaTrends, type Trend } from '../lib/ai/trends';
import { useI18n } from '../lib/i18n';
import { setHandoff } from '../lib/handoff';
import { PageHeader, Progress, ErrorText, aiProgressLabel, Notice } from '../components/ui';
import { LlmPicker } from '../components/LlmPicker';

export default function Ideas() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const [cat, setCat] = useState<Category>('curiosities');
  const [topic, setTopic] = useState('');
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [stream, setStream] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [useTrends, setUseTrends] = useState(false);

  async function loadTrends() {
    setBusy(t('Buscando tendencias…', 'Fetching trends…')); setError(null);
    try {
      const [w, h] = await Promise.all([wikipediaTrends(lang), cat === 'tech' ? hackerNewsTrends() : Promise.resolve([])]);
      const all = [...h, ...w];
      if (!all.length) throw new Error(t('No se pudieron leer las fuentes de tendencias ahora mismo.', 'Could not read trend sources right now.'));
      setTrends(all); setUseTrends(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  async function generate() {
    setError(null); setStream(''); setProg(null);
    const s = getLlmSettings();
    const trendTitles = useTrends ? trends.map((x) => x.title) : [];
    if (s.provider === 'templates') {
      const topics = topic ? [topic] : trendTitles.length ? trendTitles.slice(0, 8) : undefined;
      setIdeas(templateIdeas(cat, lang, 6, Date.now(), topics));
      return;
    }
    setBusy(t('Generando ideas…', 'Generating ideas…'));
    try {
      const res = await aiIdeas(cat, lang, 5, { topic, trends: trendTitles }, {
        onProgress: (p) => { setBusy(aiProgressLabel(p, t)); setProg(p.stage === 'download' && p.total ? p.loaded / p.total : null); },
        onToken: (tok) => { setBusy(t('Escribiendo ideas…', 'Writing ideas…')); setStream((x) => x + tok); },
      });
      setIdeas(res);
    } catch (e) {
      setError(t('No se pudo conectar con la IA de texto; estas ideas vienen de plantillas.', 'Could not reach the text AI; these ideas come from templates.') + ` (${(e as Error).message})`);
      setIdeas(templateIdeas(cat, lang, 6, Date.now(), topic ? [topic] : trendTitles.length ? trendTitles.slice(0, 8) : undefined));
    } finally { setBusy(null); setStream(''); }
  }

  const toScript = (i: Idea) => { setHandoff({ idea: i }); nav('/script'); };
  const toVideo = (i: Idea) => { setHandoff({ idea: i, script: undefined }); nav('/create'); };

  return (
    <div>
      <PageHeader title={t('Generador de ideas', 'Idea generator')} desc={t('Elige una categoría y obtén títulos llamativos, ganchos y conceptos para videos cortos.', 'Pick a category and get catchy titles, hooks and concepts for short videos.')} />
      <div className="card mb-6 space-y-5 p-5">
        <div>
          <span className="label">{t('Categoría', 'Category')}</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={`chip ${cat === c.id ? 'chip-on' : ''}`}>{c.emoji} {c[lang]}</button>)}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">{t('Tema (opcional)', 'Topic (optional)')}</span><input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('p. ej. el océano profundo', 'e.g. the deep ocean')} /></label>
          <div>
            <span className="label">{t('Tendencias', 'Trends')}</span>
            <div className="flex items-center gap-2">
              <button className="btn-ghost" onClick={loadTrends} disabled={!!busy}><TrendingUp className="size-4" />{t('Buscar tendencias de hoy', 'Get today’s trends')}</button>
              {trends.length > 0 && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={useTrends} onChange={(e) => setUseTrends(e.target.checked)} />{t('Usarlas', 'Use them')}</label>}
            </div>
          </div>
        </div>
        {trends.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {trends.slice(0, 16).map((tr) => <button key={tr.url} onClick={() => setTopic(tr.title)} className="chip" title={tr.source}>{tr.title}</button>)}
            <p className="w-full text-[11px] text-muted">{t('Fuente: artículos más leídos de Wikipedia ayer', 'Source: most-read Wikipedia articles yesterday')}{cat === 'tech' ? ' + Hacker News' : ''}. {t('Toca uno para usarlo como tema.', 'Tap one to use it as the topic.')}</p>
          </div>
        )}
        <LlmPicker />
        <button className="btn-primary" onClick={generate} disabled={!!busy}><Sparkles className="size-4" />{t('Generar ideas', 'Generate ideas')}</button>
        {busy && <Progress value={prog} label={busy} />}
        {stream && <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-xl bg-black p-3 text-[11px] text-muted">{stream}</pre>}
        <ErrorText error={error} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {ideas.map((i, k) => (
          <div key={k} className="card flex flex-col gap-3 p-5">
            <h3 className="text-lg font-bold leading-snug">{i.title}</h3>
            <p className="rounded-xl bg-brand/10 px-3 py-2 text-sm text-brand-soft">🎣 {i.hook}</p>
            <p className="text-sm text-muted">{i.description}</p>
            <p className="text-xs text-muted">🎬 {i.concept}</p>
            <p className="text-xs text-brand">{i.hashtags.join(' ')}</p>
            <div className="mt-auto flex flex-wrap gap-2">
              <button className="btn-primary btn-sm" onClick={() => toVideo(i)}><Clapperboard className="size-3.5" />{t('Crear video', 'Create video')}</button>
              <button className="btn-ghost btn-sm" onClick={() => toScript(i)}><FileText className="size-3.5" />{t('Escribir guion', 'Write script')}</button>
              <button className="btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(`${i.title}\n${i.hook}\n${i.description}\n${i.hashtags.join(' ')}`)}><Copy className="size-3.5" />{t('Copiar', 'Copy')}</button>
            </div>
          </div>
        ))}
      </div>
      {!ideas.length && !busy && <Notice>{t('Las ideas aparecerán aquí. Puedes convertir cualquiera en guion o directamente en un video.', 'Ideas will appear here. Turn any of them into a script or straight into a video.')}</Notice>}
    </div>
  );
}
