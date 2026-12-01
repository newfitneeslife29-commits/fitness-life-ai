import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wand2, Film, Check, Loader2, X, Copy } from 'lucide-react';
import { aiScript, scriptFromText, scriptText, templateScript, wordCount, type Script, type PublishKit } from '../lib/ai/script';
import { getLlmSettings } from '../lib/ai/llm';
import { CATEGORIES } from '../lib/ai/ideas';
import { STYLES, getImageSettings, setImageSettings, type ImageProvider, type ImageSettings } from '../lib/ai/images';
import { MOODS, type Mood } from '../lib/audio/music';
import { buildVideo, type PipelineProgress, type Step, type VideoPlan } from '../lib/pipeline';
import { CAPTION_PRESETS, type Aspect, type Project, type TransitionType } from '../lib/project';
import { useI18n } from '../lib/i18n';
import { getHandoff, setHandoff } from '../lib/handoff';
import { PageHeader, Segmented, Slider, ErrorText, Notice } from '../components/ui';
import { ScriptFields, ScriptGenerator, DURATIONS } from '../components/ScriptEditor';
import { LlmPicker } from '../components/LlmPicker';
import { VoiceControls, defaultVoice, type VoiceSettings } from '../components/VoiceControls';
import { ExportPanel } from '../components/ExportPanel';
import { Preview } from '../components/Preview';

export function ImageSourcePicker({ value, onChange }: { value: ImageSettings; onChange: (s: ImageSettings) => void }) {
  const { t } = useI18n();
  const set = (p: Partial<ImageSettings>) => { const n = { ...value, ...p }; onChange(n); setImageSettings(n); };
  return (
    <div className="space-y-2">
      <span className="label">{t('Fuente de imágenes', 'Image source')}</span>
      <Segmented<ImageProvider> value={value.provider} onChange={(provider) => set({ provider })} options={[
        { value: 'pollinations', label: t('IA (Pollinations)', 'AI (Pollinations)') },
        { value: 'local', label: t('IA local (SD)', 'Local AI (SD)') },
        { value: 'stock', label: t('Fotos libres', 'Free photos') },
        { value: 'art', label: t('Arte abstracto', 'Abstract art') },
      ]} />
      <p className="text-[11px] text-muted">
        {value.provider === 'pollinations' && t('Servicio público y gratuito con modelos abiertos (FLUX). Sin cuenta; tiene límite de velocidad. Si falla, se usan fotos libres o arte generado.', 'Free public service with open models (FLUX). No account; rate-limited. If it fails, free photos or generated art are used.')}
        {value.provider === 'local' && t('Stable Diffusion en tu PC (AUTOMATIC1111/Forge) iniciado con --api --cors-allow-origins=*.', 'Stable Diffusion on your PC (AUTOMATIC1111/Forge) started with --api --cors-allow-origins=*.')}
        {value.provider === 'stock' && t('Fotos con licencia Creative Commons de Openverse, con su crédito.', 'Creative Commons photos from Openverse, with credit.')}
        {value.provider === 'art' && t('Fondos abstractos creados en tu dispositivo. Funciona sin internet.', 'Abstract backgrounds made on your device. Works offline.')}
      </p>
      {value.provider === 'local' && <input className="input" value={value.localUrl} onChange={(e) => set({ localUrl: e.target.value })} />}
    </div>
  );
}

export default function CreateVideo() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const h = getHandoff();
  const [script, setScript] = useState<Script | null>(h.script ?? null);
  const [topic, setTopic] = useState(h.idea?.topic ?? h.idea?.title ?? '');
  const [duration, setDuration] = useState(30);
  const [custom, setCustom] = useState(!!h.script);
  const [scriptBusy, setScriptBusy] = useState(false);
  const [verbatim, setVerbatim] = useState<boolean | null>(null);
  const [scriptNote, setScriptNote] = useState<string | null>(null);
  const [soundFx, setSoundFx] = useState(true);
  const [polish, setPolish] = useState(true);
  const looksLikeScript = wordCount(topic) >= 35;
  const useVerbatim = verbatim ?? looksLikeScript;
  const cat = CATEGORIES.find((c) => c.id === (script?.category ?? h.idea?.category));
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [voice, setVoice] = useState<VoiceSettings>(defaultVoice(script?.lang ?? lang));
  const [images, setImages] = useState<ImageSettings>(getImageSettings);
  const [style, setStyle] = useState<keyof typeof STYLES>(cat?.id === 'horror' ? 'horror' : cat?.id === 'kids' ? '3d' : 'cinematic');
  const [mood, setMood] = useState<Mood | 'none'>(cat?.mood ?? 'cinematic');
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [captions, setCaptions] = useState<keyof typeof CAPTION_PRESETS | 'off'>('bold');
  const [transition, setTransition] = useState<TransitionType | 'mixed'>('mixed');
  const [showTitle, setShowTitle] = useState(true);
  const [prog, setProg] = useState<PipelineProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const abort = useRef<AbortController | null>(null);

  const updateScript = (s: Script) => { setScript(s); setHandoff({ script: s }); if (s.lang !== voice.voiceId.slice(0, 2)) setVoice(defaultVoice(s.lang)); };
  const scriptLang = script?.lang ?? lang;

  async function create() {
    setError(null); setProject(null);
    // One click: if there's no script yet, write it from the idea first.
    let sc = custom ? script : null;
    setScriptNote(null);
    if (!sc) {
      if (!topic.trim()) { setError(t('Escribe de qué trata tu video.', 'Write what your video is about.')); return; }
      setScriptBusy(true);
      try {
        const scriptLangGuess = /\b(the|and|is|of|you)\b/i.test(topic) && !/\b(el|la|que|de|los|es)\b/i.test(topic) ? 'en' : lang;
        if (useVerbatim) sc = await scriptFromText(topic, scriptLangGuess);
        else {
          try {
            sc = await aiScript(topic, scriptLangGuess, duration, { hook: h.idea?.hook, title: h.idea?.title, category: h.idea?.category });
          } catch (e) {
            if (getLlmSettings().provider !== 'templates') setScriptNote(t('No se pudo conectar con la IA de texto, así que se usó una plantilla genérica. Revisa tu conexión o pega tu propio guion para un resultado exacto.', 'Could not reach the text AI, so a generic template was used. Check your connection or paste your own script for an exact result.') + ` (${(e as Error).message})`);
            sc = { ...templateScript(topic, scriptLangGuess, duration, h.idea?.hook, h.idea?.title), category: h.idea?.category };
          }
        }
        setScript(sc);
        if (sc.lang !== voice.voiceId.slice(0, 2)) setVoice(defaultVoice(sc.lang));
      } catch (e) { setError((e as Error).message); return; } finally { setScriptBusy(false); }
    }
    abort.current = new AbortController();
    const plan: VideoPlan = { script: sc, aspect, voice: sc.lang !== voice.voiceId.slice(0, 2) ? defaultVoice(sc.lang) : voice, images, style, mood, musicVolume, captions, transition, showTitle, soundFx, polish };
    try { setProject(await buildVideo(plan, setProg, abort.current.signal)); }
    catch (e) { if ((e as Error).name !== 'AbortError') setError((e as Error).message); }
    finally { setProg(null); }
  }

  const steps: { id: Step; label: string }[] = useMemo(() => [
    { id: 'scenes', label: t('Analizar guion y crear escenas', 'Analyse script and build scenes') },
    { id: 'voice', label: t('Narración con IA', 'AI narration') },
    { id: 'images', label: t('Imágenes de cada escena', 'Images for each scene') },
    { id: 'music', label: t('Música original', 'Original music') },
    { id: 'assemble', label: t('Montaje, transiciones y subtítulos', 'Editing, transitions and captions') },
  ], [t]);
  const order = steps.map((s) => s.id);

  return (
    <div>
      <PageHeader title={t('Crear video con IA', 'Create AI video')} desc={t('Escribe una idea: la IA crea el guion, la voz, las escenas, la música y los subtítulos. Luego puedes editarlo todo.', 'Write an idea: AI creates the script, voice, scenes, music and captions. Then edit anything.')} />
      {!project && (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="card space-y-5 p-5">
            <h2 className="text-lg font-bold">{t('Escribe lo que quieres y la IA hace todo', 'Write what you want and AI does everything')}</h2>
            <p className="text-sm text-muted">{t('Guion, voz, imágenes de cada escena, música, efectos, subtítulos y el MP4 final listo para subir. Todo automático.', 'Script, voice, images for every scene, music, effects, captions and the final MP4 ready to upload. All automatic.')}</p>
            {!custom && (
              <>
                <textarea className="input min-h-32" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('Ej.: Un video sobre cómo se construyeron las pirámides de Egipto, con datos sorprendentes y tono de documental. O pega aquí tu guion completo y se narrará tal cual.', 'E.g.: A video about how the Egyptian pyramids were built, with surprising facts and a documentary tone. Or paste your full script and it will be narrated as written.')} />
                {topic.trim().length > 0 && (
                  <Segmented value={useVerbatim ? 'verbatim' : 'ai'} onChange={(v) => setVerbatim(v === 'verbatim')} options={[
                    { value: 'ai', label: t('La IA escribe el guion con mi idea', 'AI writes the script from my idea') },
                    { value: 'verbatim', label: t('Narrar mi texto tal cual', 'Narrate my text as written') },
                  ]} />
                )}
                {!useVerbatim && <div><span className="label">{t('Duración', 'Length')}</span><div className="flex flex-wrap gap-1.5">{DURATIONS.map((d) => <button key={d} onClick={() => setDuration(d)} className={`chip ${duration === d ? 'chip-on' : ''}`}>{d < 60 ? `${d}s` : `${d / 60} min`}</button>)}</div></div>}
                {useVerbatim && <p className="text-xs text-muted">{t(`Tu texto se narrará palabra por palabra (≈ ${Math.round(wordCount(topic) / 2.5)} s). La IA solo elige las imágenes de cada frase.`, `Your text will be narrated word for word (≈ ${Math.round(wordCount(topic) / 2.5)} s). AI only picks the images for each sentence.`)}</p>}
                <button className="btn-ghost btn-sm" onClick={() => setCustom(true)}>{t('Prefiero escribir o revisar el guion antes', 'I’d rather write or review the script first')}</button>
              </>
            )}
            {custom && (
              <>
                <ScriptGenerator initial={{ topic: topic || h.idea?.title, title: h.idea?.title, hook: h.idea?.hook }} category={h.idea?.category} onScript={updateScript} />
                {script && <div className="border-t border-line pt-5"><ScriptFields script={script} onChange={updateScript} /></div>}
                <button className="btn-ghost btn-sm" onClick={() => setCustom(false)}>{t('Volver al modo automático', 'Back to automatic mode')}</button>
              </>
            )}
            {!prog && !scriptBusy && <button className="btn-primary w-full py-3 text-base" disabled={custom && !script} onClick={create}><Wand2 className="size-5" />{custom && !script ? t('Primero genera o escribe un guion', 'First generate or write a script') : t('Generar video', 'Generate video')}</button>}
            {scriptBusy && <div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin text-brand" />{t('Escribiendo el guion…', 'Writing the script…')}</div>}
            {prog && (
              <div className="space-y-2 rounded-xl bg-panel2 p-4">
                {steps.map((s) => {
                  const idx = order.indexOf(s.id), cur = order.indexOf(prog.step);
                  const state = idx < cur ? 'done' : idx === cur ? 'now' : 'todo';
                  if (s.id === 'music' && mood === 'none') return null;
                  return (
                    <div key={s.id} className={`flex items-center gap-2 text-sm ${state === 'todo' ? 'text-muted' : ''}`}>
                      {state === 'done' ? <Check className="size-4 text-emerald-400" /> : state === 'now' ? <Loader2 className="size-4 animate-spin text-brand" /> : <span className="size-4 rounded-full border border-line" />}
                      {s.label}{state === 'now' && prog.total > 1 && <span className="text-xs text-muted">({prog.done + 1}/{prog.total}{prog.detail ? ` · ${prog.detail}` : ''})</span>}
                    </div>
                  );
                })}
                <p className="pt-1 text-[11px] text-muted">{t('La primera vez se descarga la voz elegida (~60–115 MB).', 'The first time, the chosen voice downloads (~60–115 MB).')}</p>
                <button className="btn-ghost btn-sm" onClick={() => abort.current?.abort()}><X className="size-3.5" />{t('Cancelar', 'Cancel')}</button>
              </div>
            )}
            <ErrorText error={error} />
          </div>
          <details className="card p-5">
            <summary className="cursor-pointer text-sm font-semibold">{t('Personalizar (opcional): formato, voz, imágenes, música, subtítulos…', 'Customize (optional): format, voice, images, music, captions…')}</summary>
            <div className="mt-5 space-y-5">
            <div><span className="label">{t('Formato', 'Format')}</span><Segmented value={aspect} onChange={setAspect} options={[{ value: '9:16', label: t('Vertical 9:16', 'Vertical 9:16') }, { value: '16:9', label: t('Horizontal 16:9', 'Landscape 16:9') }, { value: '1:1', label: t('Cuadrado 1:1', 'Square 1:1') }]} /></div>
            <div><span className="label">{t('Voz', 'Voice')}</span><VoiceControls value={voice} onChange={setVoice} lang={scriptLang} /></div>
            <ImageSourcePicker value={images} onChange={setImages} />
            {(images.provider === 'pollinations' || images.provider === 'local') && (
              <div><span className="label">{t('Estilo visual', 'Visual style')}</span><div className="flex flex-wrap gap-1.5">{Object.keys(STYLES).map((s) => <button key={s} onClick={() => setStyle(s as keyof typeof STYLES)} className={`chip ${style === s ? 'chip-on' : ''}`}>{s}</button>)}</div></div>
            )}
            <div>
              <span className="label">{t('Música', 'Music')}</span>
              <div className="flex flex-wrap gap-1.5">
                <button onClick={() => setMood('none')} className={`chip ${mood === 'none' ? 'chip-on' : ''}`}>{t('Sin música', 'No music')}</button>
                {MOODS.map((m) => <button key={m.id} onClick={() => setMood(m.id)} className={`chip ${mood === m.id ? 'chip-on' : ''}`}>{m[lang]}</button>)}
              </div>
              {mood !== 'none' && <div className="mt-3"><Slider label={t('Volumen de la música', 'Music volume')} value={musicVolume} min={0.05} max={0.6} onChange={setMusicVolume} format={(v) => `${Math.round(v * 100)}%`} /></div>}
            </div>
            <div><span className="label">{t('Subtítulos', 'Captions')}</span><div className="flex flex-wrap gap-1.5">{[...Object.keys(CAPTION_PRESETS), 'off'].map((c) => <button key={c} onClick={() => setCaptions(c as keyof typeof CAPTION_PRESETS | 'off')} className={`chip ${captions === c ? 'chip-on' : ''}`}>{c === 'off' ? t('Sin subtítulos', 'None') : c}</button>)}</div></div>
            <div><span className="label">{t('Transiciones', 'Transitions')}</span><div className="flex flex-wrap gap-1.5">{(['mixed', 'fade', 'zoom', 'slide-left', 'slide-up', 'wipe', 'blur', 'none'] as const).map((x) => <button key={x} onClick={() => setTransition(x)} className={`chip ${transition === x ? 'chip-on' : ''}`}>{x === 'mixed' ? t('Variadas', 'Mixed') : x}</button>)}</div></div>
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={showTitle} onChange={(e) => setShowTitle(e.target.checked)} />{t('Título gancho al inicio', 'Hook title at the start')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={soundFx} onChange={(e) => setSoundFx(e.target.checked)} />{t('Efectos de sonido (impacto, transiciones, tensión final)', 'Sound effects (impact, transitions, final build-up)')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={polish} onChange={(e) => setPolish(e.target.checked)} />{t('Acabado profesional (barra de progreso, viñeta, cierre con llamada a la acción)', 'Pro finish (progress bar, vignette, call-to-action end card)')}</label>
            </div>
    <LlmPicker />
            </div>
          </details>
        </div>
      )}
      {project && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="card p-4"><Preview project={project} /></div>
          <div className="card space-y-5 p-5">
            <Notice tone="ok">{t('Montaje listo. El MP4 final se está creando automáticamente y se guarda en tu biblioteca; luego puedes descargarlo o compartirlo directo a TikTok, Reels, Shorts o Facebook.', 'Edit ready. The final MP4 is being created automatically and saved to your library; then download it or share it straight to TikTok, Reels, Shorts or Facebook.')}</Notice>
            {project.meta?.voiceError ? <Notice tone="warn">{t('No se pudo descargar la voz (¿sin conexión?), así que el video se creó sin narración, con subtítulos. Conéctate y vuelve a generarlo para añadir la voz.', 'The voice could not be downloaded (offline?), so the video was made without narration, with captions. Connect and generate again to add the voice.')} ({String(project.meta.voiceError)})</Notice> : null}
            {scriptNote && <Notice tone="warn">{scriptNote}</Notice>}
            <PublishKitCard kit={project.meta?.publish as PublishKit | undefined} />
            {script && <details className="rounded-xl bg-panel2 p-3 text-sm"><summary className="cursor-pointer font-semibold">{t('Ver guion narrado', 'See narrated script')}</summary><p className="mt-2 whitespace-pre-line text-muted">{scriptText(script)}</p></details>}
            {Number(project.meta?.imageFallbacks) > 0 && <Notice>{t('Algunas imágenes se tomaron de una fuente alternativa gratuita porque la elegida no respondió.', 'Some images came from a free alternative source because the chosen one did not respond.')}</Notice>}
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => nav(`/editor/${project.id}`)}><Film className="size-4" />{t('Abrir en el editor', 'Open in editor')}</button>
              <button className="btn-ghost" onClick={() => setProject(null)}>{t('Crear otro', 'Create another')}</button>
            </div>
            <ExportPanel project={project} autoStart />
          </div>
        </div>
      )}
    </div>
  );
}

function PublishKitCard({ kit }: { kit?: PublishKit }) {
  const { t } = useI18n();
  if (!kit) return null;
  const all = `${kit.title}\n\n${kit.description}\n\n${kit.hashtags.join(' ')}`;
  const copy = (txt: string) => { navigator.clipboard?.writeText(txt).catch(() => {}); };
  return (
    <div className="space-y-2 rounded-xl border border-brand/40 bg-brand/5 p-4">
      <div className="flex items-center justify-between"><span className="label mb-0">{t('Listo para publicar', 'Ready to post')}</span><button className="btn-ghost btn-sm" onClick={() => copy(all)}><Copy className="size-3.5" />{t('Copiar todo', 'Copy all')}</button></div>
      <p className="font-bold">{kit.title}</p>
      {kit.description && <p className="text-sm text-muted">{kit.description}</p>}
      <p className="text-sm text-brand">{kit.hashtags.join(' ')}</p>
    </div>
  );
}
