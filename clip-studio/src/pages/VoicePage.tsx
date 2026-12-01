import { useState } from 'react';
import { Play, Wand2, Download, Save } from 'lucide-react';
import { synthesize } from '../lib/ai/tts';
import { useI18n, type Lang } from '../lib/i18n';
import { addMedia } from '../lib/db';
import { downloadBlob } from '../lib/util';
import { PageHeader, Progress, ErrorText, aiProgressLabel, Notice } from '../components/ui';
import { VoiceControls, defaultVoice, type VoiceSettings } from '../components/VoiceControls';

export default function VoicePage() {
  const { t, lang: ui } = useI18n();
  const [lang, setLang] = useState<Lang>(ui);
  const [text, setText] = useState(() => sessionStorage.getItem('cs-voice-text') || '');
  const [voice, setVoice] = useState<VoiceSettings>(defaultVoice(ui));
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; duration: number } | null>(null);
  const [saved, setSaved] = useState(false);

  async function run(preview: boolean) {
    const src = preview ? (text.trim() || (lang === 'es' ? 'Hola, así suena esta voz en tus videos.' : 'Hi, this is how this voice sounds in your videos.')).slice(0, 180) : text;
    if (!src.trim()) { setError(t('Escribe el texto a narrar.', 'Write the text to narrate.')); return; }
    setError(null); setSaved(false); setBusy(t('Preparando voz…', 'Preparing voice…')); setProg(null);
    try {
      const r = await synthesize(src, { ...voice, onProgress: (p) => { setBusy(aiProgressLabel(p, t)); setProg(p.total ? p.loaded / p.total : null); } });
      if (result) URL.revokeObjectURL(result.url);
      const url = URL.createObjectURL(r.blob);
      setResult({ blob: r.blob, url, duration: r.duration });
      if (preview) new Audio(url).play().catch(() => {});
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <div>
      <PageHeader title={t('Generador de voz', 'Voice generator')} desc={t('Voces neuronales Piper (código abierto) que funcionan en tu dispositivo. La voz se descarga una vez y queda guardada.', 'Piper neural voices (open source) running on your device. Each voice downloads once and stays cached.')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-4 p-5">
          <label className="block"><span className="label">{t('Texto', 'Text')}</span>
            <textarea className="input min-h-56" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Escribe o pega aquí la narración…', 'Type or paste the narration…')} />
          </label>
          <p className="text-xs text-muted">{text.split(/\s+/).filter(Boolean).length} {t('palabras', 'words')}</p>
        </div>
        <div className="card space-y-5 p-5">
          <VoiceControls value={voice} onChange={setVoice} lang={lang} setLang={setLang} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => run(true)} disabled={!!busy}><Play className="size-4" />{t('Vista previa', 'Preview')}</button>
            <button className="btn-primary" onClick={() => run(false)} disabled={!!busy}><Wand2 className="size-4" />{t('Generar narración', 'Generate narration')}</button>
          </div>
          {busy && <Progress value={prog} label={busy} />}
          <ErrorText error={error} />
          {result && (
            <div className="space-y-3 rounded-xl bg-panel2 p-4">
              <audio src={result.url} controls className="w-full" />
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(result.blob, `voz-${Date.now()}.wav`)}><Download className="size-3.5" />WAV</button>
                <button className="btn-ghost btn-sm" disabled={saved} onClick={async () => { await addMedia(result.blob, `${t('Voz', 'Voice')} — ${text.slice(0, 30)}`, 'tts'); setSaved(true); }}><Save className="size-3.5" />{saved ? t('Guardado', 'Saved') : t('Guardar en biblioteca', 'Save to library')}</button>
              </div>
            </div>
          )}
          <Notice>{t('Las emociones ajustan ritmo, tono, energía y variación de la voz. Para la sincronización con el video, usa “Crear video con IA” o añade la voz en el editor.', 'Emotions adjust pace, pitch, energy and variation. To sync with a video, use “Create AI video” or add the voice in the editor.')}</Notice>
        </div>
      </div>
    </div>
  );
}
