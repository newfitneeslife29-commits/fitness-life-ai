import { useEffect, useRef, useState } from 'react';
import { Download, Share2, Film, Save, X } from 'lucide-react';
import type { Project } from '../lib/project';
import { projectDuration } from '../lib/project';
import { exportProject, supportsExport, PLATFORM_PRESETS, type Quality } from '../lib/render/export';
import { addMedia } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { downloadBlob, slug, fmtTime } from '../lib/util';
import { Progress, ErrorText, Segmented, Notice } from './ui';

export function ExportPanel({ project, autoStart = false }: { project: Project; autoStart?: boolean }) {
  const { t } = useI18n();
  const [res, setRes] = useState<720 | 1080 | 2160>(1080);
  const [quality, setQuality] = useState<Quality>('high');
  const [fps, setFps] = useState(30);
  const [prog, setProg] = useState<{ v: number; stage: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; url: string; secs: number } | null>(null);
  const [saved, setSaved] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const dur = projectDuration(project);
  const started = useRef(false);
  useEffect(() => {
    // One-click flow: render the MP4 right away so it's ready to save and publish.
    if (autoStart && !started.current && supportsExport()) { started.current = true; void run(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);
  const presets = PLATFORM_PRESETS.filter((p) => p.aspect === project.aspect);

  async function run() {
    setError(null); setOut(null); setSaved(false);
    abort.current = new AbortController();
    const t0 = performance.now();
    try {
      const blob = await exportProject(project, { resolution: res, quality, fps, signal: abort.current.signal, onProgress: (v, stage) => setProg({ v, stage }) });
      setOut({ blob, url: URL.createObjectURL(blob), secs: (performance.now() - t0) / 1000 });
      if (autoStart) { await addMedia(blob, `${project.name}.mp4`, 'export'); setSaved(true); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    } finally { setProg(null); }
  }
  const stageLabel = (s: string) => s === 'audio' ? t('Mezclando audio…', 'Mixing audio…') : s === 'audio-encode' ? t('Codificando audio…', 'Encoding audio…') : t('Renderizando video…', 'Rendering video…');
  const share = async () => {
    if (!out) return;
    const file = new File([out.blob], `${slug(project.name)}.mp4`, { type: 'video/mp4' });
    try { await navigator.share({ files: [file], title: project.name }); } catch { /* cancelled */ }
  };
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare && out && navigator.canShare({ files: [new File([out.blob], 'v.mp4', { type: 'video/mp4' })] });

  if (!supportsExport()) return <Notice tone="warn">{t('Este navegador no permite codificar video (WebCodecs). Usa Chrome, Edge, Firefox o Safari actualizados.', 'This browser cannot encode video (WebCodecs). Use an up-to-date Chrome, Edge, Firefox or Safari.')}</Notice>;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div><span className="label">{t('Resolución', 'Resolution')}</span><Segmented value={res} onChange={setRes} options={[{ value: 720, label: '720p' }, { value: 1080, label: '1080p' }, { value: 2160, label: '4K' }]} /></div>
        <div><span className="label">{t('Calidad', 'Quality')}</span><Segmented value={quality} onChange={setQuality} options={[{ value: 'low', label: t('Ligera', 'Small') }, { value: 'medium', label: t('Media', 'Medium') }, { value: 'high', label: t('Alta', 'High') }]} /></div>
        <div><span className="label">FPS</span><Segmented value={fps} onChange={setFps} options={[{ value: 24, label: '24' }, { value: 30, label: '30' }, { value: 60, label: '60' }]} /></div>
      </div>
      {res === 2160 && <Notice tone="warn">{t('4K solo mejora la imagen si tu material es 4K y requiere un equipo potente; puede tardar varias veces más.', '4K only helps if your footage is 4K and needs a powerful device; it can take several times longer.')}</Notice>}
      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted">
        {presets.map((p) => <span key={p.id} className={`rounded-full border px-2.5 py-1 ${dur > p.maxSec ? 'border-amber-400/50 text-amber-200' : 'border-line'}`}>{p.name}: {p.note}{dur > p.maxSec ? ` — ${t('demasiado largo', 'too long')}` : ' ✓'}</span>)}
      </div>
      {!prog && <button className="btn-primary" onClick={run} disabled={dur <= 0}><Film className="size-4" />{t('Exportar MP4', 'Export MP4')} ({fmtTime(dur)})</button>}
      {prog && (
        <div className="space-y-2">
          <Progress value={prog.v} label={stageLabel(prog.stage)} sub={t('Se procesa en tu dispositivo. Mantén esta pestaña abierta.', 'Processing on your device. Keep this tab open.')} />
          <button className="btn-ghost btn-sm" onClick={() => abort.current?.abort()}><X className="size-3.5" />{t('Cancelar', 'Cancel')}</button>
        </div>
      )}
      <ErrorText error={error} />
      {out && (
        <div className="space-y-3 rounded-xl bg-panel2 p-4">
          <video src={out.url} controls playsInline className="mx-auto max-h-[50vh] rounded-lg bg-black" />
          <p className="text-xs text-muted">MP4 · {(out.blob.size / 1e6).toFixed(1)} MB · {t('listo en', 'done in')} {Math.round(out.secs)} s</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" onClick={() => downloadBlob(out.blob, `${slug(project.name)}.mp4`)}><Download className="size-3.5" />{t('Descargar', 'Download')}</button>
            {canShare && <button className="btn-ghost btn-sm" onClick={share}><Share2 className="size-3.5" />{t('Compartir en TikTok, Reels…', 'Share to TikTok, Reels…')}</button>}
            <button className="btn-ghost btn-sm" disabled={saved} onClick={async () => { await addMedia(out.blob, `${project.name}.mp4`, 'export'); setSaved(true); }}><Save className="size-3.5" />{saved ? t('Guardado', 'Saved') : t('Guardar en biblioteca', 'Save to library')}</button>
          </div>
          <p className="text-[11px] text-muted">{t('Publicar: en el teléfono, “Compartir” abre directamente TikTok, Instagram, YouTube o Facebook. En computadora, descarga y súbelo desde su web.', 'Publishing: on phones, “Share” opens TikTok, Instagram, YouTube or Facebook directly. On desktop, download and upload it on their site.')}</p>
        </div>
      )}
    </div>
  );
}
