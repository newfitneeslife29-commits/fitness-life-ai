import { useEffect, useRef, useState } from 'react';
import { Sparkles, Download, Wand2, Eraser } from 'lucide-react';
import { generateImage, getImageSettings, proceduralArt, STYLES } from '../lib/ai/images';
import { removeBackground } from '../lib/ai/vision';
import { templateIdeas, CATEGORIES, type Category } from '../lib/ai/ideas';
import { addMedia, loadImage } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { downloadBlob, slug } from '../lib/util';
import { PageHeader, Segmented, Progress, ErrorText, FileDrop, aiProgressLabel } from '../components/ui';

const FORMATS = { youtube: { w: 1280, h: 720, label: 'YouTube' }, facebook: { w: 1200, h: 630, label: 'Facebook' }, vertical: { w: 1080, h: 1920, label: 'Reels/Shorts/TikTok' }, square: { w: 1080, h: 1080, label: 'Instagram' } };
type Fmt = keyof typeof FORMATS;
interface Inputs { title: string; subtitle: string; accent: string; bg: HTMLImageElement | null; subject: HTMLImageElement | null }

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, font: string, maxSize: number) {
  for (let size = maxSize; size > 16; size -= 4) {
    ctx.font = `900 ${size}px ${font}`;
    const words = text.split(/\s+/); const lines: string[] = []; let line = '';
    for (const w of words) { const tst = line ? `${line} ${w}` : w; if (line && ctx.measureText(tst).width > maxW) { lines.push(line); line = w; } else line = tst; }
    lines.push(line);
    if (lines.length * size * 1.05 <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, size };
  }
  return { lines: [text], size: 16 };
}
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / r, sh = h / r;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}
function drawTitle(ctx: CanvasRenderingContext2D, title: string, x: number, y: number, w: number, h: number, color: string, accent: string, align: CanvasTextAlign, highlightLast = true) {
  const { lines, size } = fitText(ctx, title.toUpperCase(), w, h, 'Impact, Inter, sans-serif', Math.min(h / 1.5, 200));
  ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
  const total = lines.length * size * 1.05;
  lines.forEach((l, i) => {
    const ly = y + (h - total) / 2 + i * size * 1.05;
    const lx = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
    ctx.lineWidth = size * 0.14; ctx.strokeStyle = '#000'; ctx.strokeText(l, lx, ly);
    ctx.fillStyle = highlightLast && i === lines.length - 1 ? accent : color; ctx.fillText(l, lx, ly);
  });
}
const LAYOUTS: ((ctx: CanvasRenderingContext2D, W: number, H: number, p: Inputs) => void)[] = [
  // 1. Subject right, title left
  (ctx, W, H, p) => {
    if (p.bg) cover(ctx, p.bg, 0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.6, 'rgba(0,0,0,0.1)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (p.subject) { const h = H * 0.95, w = h * (p.subject.naturalWidth / p.subject.naturalHeight); ctx.drawImage(p.subject, W - w * 0.95, H - h, w, h); }
    drawTitle(ctx, p.title, W * 0.05, H * 0.1, W * (p.subject ? 0.55 : 0.9), H * 0.65, '#fff', p.accent, 'left');
    if (p.subtitle) { ctx.font = `800 ${H * 0.06}px Inter, sans-serif`; ctx.fillStyle = p.accent; ctx.textAlign = 'left'; ctx.fillText(p.subtitle, W * 0.05, H * 0.82); }
  },
  // 2. Big centred title with accent bar
  (ctx, W, H, p) => {
    if (p.bg) { cover(ctx, p.bg, 0, 0, W, H); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H); }
    if (p.subject) { const h = H * 0.7, w = h * (p.subject.naturalWidth / p.subject.naturalHeight); ctx.drawImage(p.subject, (W - w) / 2, H - h, w, h); }
    ctx.fillStyle = p.accent; ctx.fillRect(W * 0.08, H * 0.08, W * 0.84, H * 0.3);
    drawTitle(ctx, p.title, W * 0.1, H * 0.09, W * 0.8, H * 0.28, '#fff', '#000', 'center', false);
    if (p.subtitle) { ctx.font = `800 ${H * 0.055}px Inter, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.lineWidth = 8; ctx.strokeStyle = '#000'; ctx.strokeText(p.subtitle, W / 2, H * 0.47); ctx.fillText(p.subtitle, W / 2, H * 0.47); }
  },
  // 3. Split screen
  (ctx, W, H, p) => {
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, W, H);
    if (p.bg) cover(ctx, p.bg, W / 2, 0, W / 2, H);
    if (p.subject) { const h = H * 0.9, w = h * (p.subject.naturalWidth / p.subject.naturalHeight); ctx.drawImage(p.subject, W * 0.75 - w / 2, H - h, w, h); }
    ctx.fillStyle = p.accent; ctx.fillRect(W / 2 - 6, 0, 12, H);
    drawTitle(ctx, p.title, W * 0.04, H * 0.1, W * 0.42, H * 0.7, '#fff', p.accent, 'left');
    if (p.subtitle) { ctx.font = `700 ${H * 0.05}px Inter, sans-serif`; ctx.fillStyle = '#bbb'; ctx.textAlign = 'left'; ctx.fillText(p.subtitle, W * 0.04, H * 0.86); }
  },
  // 4. Glow frame
  (ctx, W, H, p) => {
    if (p.bg) cover(ctx, p.bg, 0, 0, W, H);
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, Math.max(W, H) * 0.7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.85)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.shadowColor = p.accent; ctx.shadowBlur = 40; ctx.strokeStyle = p.accent; ctx.lineWidth = 14; ctx.strokeRect(20, 20, W - 40, H - 40); ctx.shadowBlur = 0;
    if (p.subject) { const h = H * 0.8, w = h * (p.subject.naturalWidth / p.subject.naturalHeight); ctx.drawImage(p.subject, W * 0.08, H - h - 20, w, h); }
    drawTitle(ctx, p.title, p.subject ? W * 0.45 : W * 0.1, H * 0.55, p.subject ? W * 0.5 : W * 0.8, H * 0.38, '#fff', p.accent, p.subject ? 'right' : 'center');
    if (p.subtitle) { ctx.font = `900 ${H * 0.07}px Inter, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(p.subtitle, W / 2, H * 0.1 + 20); }
  },
];

export default function Thumbnails() {
  const { t, lang } = useI18n();
  const [fmt, setFmt] = useState<Fmt>('youtube');
  const [title, setTitle] = useState(lang === 'es' ? 'El secreto que nadie te cuenta' : 'The secret nobody tells you');
  const [subtitle, setSubtitle] = useState('');
  const [accent, setAccent] = useState('#ffb066');
  const [bgPrompt, setBgPrompt] = useState('');
  const [bg, setBg] = useState<HTMLImageElement | null>(null);
  const [subject, setSubject] = useState<HTMLImageElement | null>(null);
  const [cat, setCat] = useState<Category>('curiosities');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const { w, h } = FORMATS[fmt];

  useEffect(() => { proceduralArt('thumb', 1280, 720, 7).then((r) => loadImage(URL.createObjectURL(r.blob))).then(setBg).catch(() => {}); }, []);
  useEffect(() => {
    LAYOUTS.forEach((draw, i) => {
      const c = canvases.current[i]; if (!c) return;
      c.width = w; c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, w, h);
      draw(ctx, w, h, { title, subtitle, accent, bg, subject });
    });
  }, [w, h, title, subtitle, accent, bg, subject]);

  async function genBg() {
    setError(null); setBusy(t('Generando fondo con IA…', 'Generating AI background…'));
    try { const r = await generateImage(`${bgPrompt || title}, ${STYLES.cinematic}, no text`, Math.min(1344, w), Math.min(1344, h), Math.floor(Math.random() * 1e6), getImageSettings()); setBg(await loadImage(URL.createObjectURL(r.blob))); }
    catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function setSubjectFile(f: File, cut: boolean) {
    setError(null);
    try {
      let blob: Blob = f;
      if (cut) { setBusy(t('Quitando fondo…', 'Removing background…')); blob = await removeBackground(f, (p) => setBusy(aiProgressLabel(p, t))); }
      setSubject(await loadImage(URL.createObjectURL(blob)));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  const save = (i: number, toLib = false) => canvases.current[i]?.toBlob(async (b) => { if (!b) return; if (toLib) await addMedia(b, `Miniatura ${i + 1} — ${title}`, 'thumbnail'); else downloadBlob(b, `miniatura-${i + 1}-${slug(title)}.png`); }, 'image/png');
  const [cutBg, setCutBg] = useState(true);

  return (
    <div>
      <PageHeader title={t('Generador de miniaturas', 'Thumbnail generator')} desc={t('Crea portadas llamativas en 4 diseños a la vez para comparar. Fondo con IA, recorte automático de la persona y títulos generados.', 'Create eye-catching covers in 4 designs at once to compare. AI background, automatic subject cut-out and generated titles.')} />
      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="card space-y-4 p-5">
          <Segmented value={fmt} onChange={setFmt} options={Object.entries(FORMATS).map(([k, v]) => ({ value: k as Fmt, label: v.label }))} />
          <label className="block"><span className="label">{t('Título', 'Title')}</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <div className="flex gap-2">
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c[lang]}</option>)}</select>
            <button className="btn-ghost" title={t('Sugerir título', 'Suggest title')} onClick={() => setTitle(templateIdeas(cat, lang, 1, Date.now())[0].title)}><Wand2 className="size-4" /></button>
          </div>
          <label className="block"><span className="label">{t('Texto secundario', 'Secondary text')}</span><input className="input" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder={t('p. ej. PARTE 2', 'e.g. PART 2')} /></label>
          <label className="flex items-center gap-3 text-sm">{t('Color de acento', 'Accent color')}<input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-9 w-16 rounded" /></label>
          <div className="space-y-2">
            <span className="label">{t('Fondo', 'Background')}</span>
            <div className="flex gap-2"><input className="input" value={bgPrompt} onChange={(e) => setBgPrompt(e.target.value)} placeholder={t('Describe el fondo (opcional)', 'Describe the background (optional)')} /><button className="btn-primary" onClick={genBg} disabled={!!busy}><Sparkles className="size-4" /></button></div>
            <label className="btn-ghost btn-sm cursor-pointer">{t('Subir fondo', 'Upload background')}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBg(await loadImage(URL.createObjectURL(f))); }} /></label>
          </div>
          <div className="space-y-2">
            <span className="label">{t('Persona u objeto', 'Person or object')}</span>
            <FileDrop accept="image/*" label={t('Sube una foto', 'Upload a photo')} onFiles={(f) => setSubjectFile(f[0], cutBg)} />
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={cutBg} onChange={(e) => setCutBg(e.target.checked)} /><Eraser className="size-3.5" />{t('Eliminar fondo automáticamente', 'Remove background automatically')}</label>
            {subject && <button className="btn-ghost btn-sm" onClick={() => setSubject(null)}>{t('Quitar foto', 'Remove photo')}</button>}
          </div>
          {busy && <Progress value={null} label={busy} />}
          <ErrorText error={error} />
        </div>
        <div className={`grid gap-4 ${fmt === 'vertical' ? 'grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-2'}`}>
          {LAYOUTS.map((_, i) => (
            <div key={i} className="card overflow-hidden">
              <canvas ref={(el) => { canvases.current[i] = el; }} className="w-full" />
              <div className="flex items-center justify-between p-2">
                <span className="text-xs text-muted">{t('Diseño', 'Design')} {i + 1}</span>
                <span className="flex gap-1.5">
                  <button className="btn-ghost btn-sm" onClick={() => save(i, true)}>{t('Biblioteca', 'Library')}</button>
                  <button className="btn-primary btn-sm" onClick={() => save(i)}><Download className="size-3.5" />PNG</button>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
