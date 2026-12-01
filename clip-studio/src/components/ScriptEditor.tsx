import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { aiScript, estimateSeconds, scriptFromText, scriptText, templateScript, wordCount, type Script } from '../lib/ai/script';
import { getLlmSettings } from '../lib/ai/llm';
import type { Category } from '../lib/ai/ideas';
import { useI18n } from '../lib/i18n';
import { Progress, ErrorText, aiProgressLabel, Field } from './ui';
import { LlmPicker } from './LlmPicker';

export const DURATIONS = [15, 30, 60, 90, 120, 180];

export function ScriptGenerator({ initial, onScript, category }: { initial?: { topic?: string; title?: string; hook?: string }; onScript: (s: Script) => void; category?: Category }) {
  const { t, lang } = useI18n();
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const [duration, setDuration] = useState(30);
  const [tone, setTone] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [stream, setStream] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (!topic.trim()) { setError(t('Escribe una idea o tema.', 'Write an idea or topic.')); return; }
    setError(null); setStream('');
    const s = getLlmSettings();
    if (s.provider === 'templates') { onScript({ ...templateScript(topic, lang, duration, initial?.hook, initial?.title), category }); return; }
    setBusy(t('Escribiendo guion…', 'Writing script…'));
    try {
      if (wordCount(topic) >= 35 && confirmVerbatim) { onScript(await scriptFromText(topic, lang)); return; }
      const sc = await aiScript(topic, lang, duration, { hook: initial?.hook, title: initial?.title, tone, category }, {
        onProgress: (p) => { setBusy(aiProgressLabel(p, t)); setProg(p.stage === 'download' && p.total ? p.loaded / p.total : null); },
        onToken: (tok) => { setBusy(t('Escribiendo guion…', 'Writing script…')); setProg(null); setStream((x) => x + tok); },
      });
      onScript(sc);
    } catch (e) {
      setError(t('No se pudo conectar con la IA de texto; se usó una plantilla genérica. Revisa tu conexión.', 'Could not reach the text AI; a generic template was used. Check your connection.') + ` (${(e as Error).message})`);
      onScript({ ...templateScript(topic, lang, duration, initial?.hook, initial?.title), category });
    } finally { setBusy(null); setStream(''); }
  }
  const [confirmVerbatim, setConfirmVerbatim] = useState(true);

  return (
    <div className="space-y-4">
      <Field label={t('Idea, tema o tu guion completo', 'Idea, topic or your full script')}>
        <textarea className="input min-h-20" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('p. ej. Por qué los pulpos tienen tres corazones', 'e.g. Why octopuses have three hearts')} />
      </Field>
      {wordCount(topic) >= 35 && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirmVerbatim} onChange={(e) => setConfirmVerbatim(e.target.checked)} />{t('Usar mi texto como narración exacta', 'Use my text as the exact narration')}</label>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="label">{t('Duración', 'Length')}</span>
          <div className="flex flex-wrap gap-1.5">{DURATIONS.map((d) => <button key={d} onClick={() => setDuration(d)} className={`chip ${duration === d ? 'chip-on' : ''}`}>{d < 60 ? `${d}s` : `${d / 60} min`}</button>)}</div>
        </div>
        <Field label={t('Tono (opcional)', 'Tone (optional)')}><input className="input" value={tone} onChange={(e) => setTone(e.target.value)} placeholder={t('divertido, misterioso, inspirador…', 'funny, mysterious, inspiring…')} /></Field>
      </div>
      <LlmPicker />
      <button className="btn-primary" onClick={go} disabled={!!busy}><Sparkles className="size-4" />{t('Generar guion', 'Generate script')}</button>
      {busy && <Progress value={prog} label={busy} />}
      {stream && <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-black p-3 text-[11px] text-muted">{stream}</pre>}
      <ErrorText error={error} />
    </div>
  );
}

export function ScriptFields({ script, onChange }: { script: Script; onChange: (s: Script) => void }) {
  const { t } = useI18n();
  const secs = estimateSeconds(scriptText(script));
  const set = (p: Partial<Script>) => onChange({ ...script, ...p, scenes: p.scenes ?? (p.hook || p.body || p.ending || p.cta ? undefined : script.scenes) });
  const over = secs > script.duration * 1.15;
  return (
    <div className="space-y-4">
      <Field label={t('Título', 'Title')}><input className="input" value={script.title} onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field label={t('Gancho (primeros 3 segundos)', 'Hook (first 3 seconds)')}><textarea className="input min-h-14" value={script.hook} onChange={(e) => set({ hook: e.target.value })} /></Field>
      <Field label={t('Desarrollo y narración (una frase por línea)', 'Body narration (one sentence per line)')}>
        <textarea className="input min-h-40" value={script.body.join('\n')} onChange={(e) => set({ body: e.target.value.split('\n') })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Final', 'Ending')}><textarea className="input min-h-14" value={script.ending} onChange={(e) => set({ ending: e.target.value })} /></Field>
        <Field label={t('Llamada a la acción', 'Call to action')}><textarea className="input min-h-14" value={script.cta} onChange={(e) => set({ cta: e.target.value })} /></Field>
      </div>
      <p className={`text-xs ${over ? 'text-amber-300' : 'text-muted'}`}>
        {wordCount(scriptText(script))} {t('palabras', 'words')} · ≈ {Math.round(secs)} s {t('de narración', 'of narration')} ({t('objetivo', 'target')} {script.duration} s)
        {over && ` · ${t('Es más largo que el objetivo; recorta o elige más duración.', 'Longer than the target; trim it or choose a longer length.')}`}
      </p>
    </div>
  );
}
