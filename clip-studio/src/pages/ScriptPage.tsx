import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clapperboard, Mic, Download, Copy } from 'lucide-react';
import { scriptText, type Script } from '../lib/ai/script';
import { wordsFromText, groupWords, toSRT } from '../lib/render/captions';
import { estimateSeconds } from '../lib/ai/script';
import { useI18n } from '../lib/i18n';
import { getHandoff, setHandoff } from '../lib/handoff';
import { downloadBlob, slug } from '../lib/util';
import { PageHeader } from '../components/ui';
import { ScriptFields, ScriptGenerator } from '../components/ScriptEditor';

export default function ScriptPage() {
  const { t } = useI18n();
  const nav = useNavigate();
  const h = getHandoff();
  const [script, setScript] = useState<Script | null>(h.script ?? null);
  const update = (s: Script) => { setScript(s); setHandoff({ script: s }); };
  const srt = () => {
    const text = scriptText(script!);
    return toSRT(groupWords(wordsFromText(text, 0, estimateSeconds(text)), 5));
  };
  return (
    <div>
      <PageHeader title={t('Generador de guiones', 'Script generator')} desc={t('Convierte cualquier idea en un guion con gancho, desarrollo, final y llamada a la acción. Edítalo antes de crear el video.', 'Turn any idea into a script with hook, body, ending and call to action. Edit it before making the video.')} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="card p-5"><ScriptGenerator initial={{ topic: h.idea?.topic ?? h.idea?.title, title: h.idea?.title, hook: h.idea?.hook }} category={h.idea?.category} onScript={update} /></div>
        <div className="card p-5">
          {script ? (
            <>
              <ScriptFields script={script} onChange={update} />
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => { setHandoff({ script }); nav('/create'); }}><Clapperboard className="size-4" />{t('Crear video con este guion', 'Create video from this script')}</button>
                <button className="btn-ghost" onClick={() => { sessionStorage.setItem('cs-voice-text', scriptText(script)); nav('/voice'); }}><Mic className="size-4" />{t('Generar voz', 'Generate voice')}</button>
                <button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(scriptText(script))}><Copy className="size-4" />{t('Copiar', 'Copy')}</button>
                <button className="btn-ghost" onClick={() => downloadBlob(new Blob([`${script.title}\n\n${scriptText(script)}`], { type: 'text/plain' }), `${slug(script.title)}.txt`)}><Download className="size-4" />TXT</button>
                <button className="btn-ghost" onClick={() => downloadBlob(new Blob([srt()], { type: 'text/plain' }), `${slug(script.title)}.srt`)}><Download className="size-4" />SRT</button>
              </div>
              <p className="mt-3 text-[11px] text-muted">{t('El SRT usa tiempos estimados. Al crear el video, los subtítulos se sincronizan con la voz real.', 'The SRT uses estimated timing. When you create the video, captions sync to the real voice.')}</p>
            </>
          ) : <p className="py-16 text-center text-sm text-muted">{t('Tu guion aparecerá aquí, listo para editar.', 'Your script will appear here, ready to edit.')}</p>}
        </div>
      </div>
    </div>
  );
}
