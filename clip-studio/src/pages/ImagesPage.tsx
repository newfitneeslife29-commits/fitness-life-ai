import { useState } from 'react';
import { Sparkles, Download, Save, Search, Eraser } from 'lucide-react';
import { generateImage, searchStock, fetchStock, STYLES, getImageSettings, type ImageSettings, type StockResult } from '../lib/ai/images';
import { removeBackground } from '../lib/ai/vision';
import { addMedia } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { downloadBlob } from '../lib/util';
import { PageHeader, Segmented, Progress, ErrorText, FileDrop, aiProgressLabel, Notice } from '../components/ui';
import { ImageSourcePicker } from './CreateVideo';

interface Img { blob: Blob; url: string; credit?: string; saved?: boolean }
const SIZES = { '9:16': [768, 1344], '16:9': [1344, 768], '1:1': [1024, 1024] } as const;

export default function ImagesPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'gen' | 'stock' | 'bg'>('gen');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<keyof typeof STYLES>('cinematic');
  const [size, setSize] = useState<keyof typeof SIZES>('9:16');
  const [count, setCount] = useState(2);
  const [settings, setSettings] = useState<ImageSettings>(getImageSettings);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<Img[]>([]);
  const [stock, setStock] = useState<StockResult[]>([]);
  const add = (blob: Blob, credit?: string) => setImages((x) => [{ blob, url: URL.createObjectURL(blob), credit }, ...x]);

  async function gen() {
    if (!prompt.trim()) return;
    setError(null);
    const [w, h] = SIZES[size];
    for (let i = 0; i < count; i++) {
      setBusy(t(`Generando imagen ${i + 1} de ${count}…`, `Generating image ${i + 1} of ${count}…`));
      try { const r = await generateImage(`${prompt}, ${STYLES[style]}`, w, h, Math.floor(Math.random() * 1e6), settings); add(r.blob, r.credit); if (r.fellBack) setError(t('La fuente elegida no respondió; se usó una alternativa gratuita.', 'The chosen source did not respond; a free alternative was used.')); }
      catch (e) { setError((e as Error).message); }
    }
    setBusy(null);
  }
  async function search() {
    setError(null); setBusy(t('Buscando…', 'Searching…'));
    try { setStock(await searchStock(prompt, 20)); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function removeBg(f: File) {
    setError(null); setBusy(t('Quitando fondo…', 'Removing background…'));
    try { add(await removeBackground(f, (p) => setBusy(aiProgressLabel(p, t)))); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <div>
      <PageHeader title={t('Generador de imágenes', 'Image generator')} desc={t('Crea imágenes con IA, busca fotos libres de derechos o quita el fondo de tus fotos.', 'Create AI images, find royalty-free photos or remove photo backgrounds.')}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'gen', label: t('Generar', 'Generate') }, { value: 'stock', label: t('Fotos libres', 'Free photos') }, { value: 'bg', label: t('Quitar fondo', 'Remove BG') }]} />
      </PageHeader>
      <div className="card mb-6 space-y-4 p-5">
        {tab !== 'bg' && <textarea className="input min-h-20" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={tab === 'gen' ? t('Describe la imagen (mejor en inglés): a lighthouse in a storm at night…', 'Describe the image: a lighthouse in a storm at night…') : t('Buscar: océano, ciudad, montaña…', 'Search: ocean, city, mountain…')} />}
        {tab === 'gen' && (
          <>
            <ImageSourcePicker value={settings} onChange={setSettings} />
            <div className="flex flex-wrap gap-1.5">{Object.keys(STYLES).map((s) => <button key={s} className={`chip ${style === s ? 'chip-on' : ''}`} onClick={() => setStyle(s as keyof typeof STYLES)}>{s}</button>)}</div>
            <div className="flex flex-wrap gap-4">
              <Segmented value={size} onChange={setSize} options={Object.keys(SIZES).map((k) => ({ value: k as keyof typeof SIZES, label: k }))} />
              <Segmented value={count} onChange={setCount} options={[1, 2, 4].map((n) => ({ value: n, label: `×${n}` }))} />
            </div>
            <button className="btn-primary" onClick={gen} disabled={!!busy || !prompt.trim()}><Sparkles className="size-4" />{t('Generar', 'Generate')}</button>
          </>
        )}
        {tab === 'stock' && <button className="btn-primary" onClick={search} disabled={!!busy || !prompt.trim()}><Search className="size-4" />{t('Buscar en Openverse', 'Search Openverse')}</button>}
        {tab === 'bg' && (
          <>
            <FileDrop accept="image/*" label={t('Sube una foto (persona u objeto)', 'Upload a photo (person or object)')} onFiles={(f) => removeBg(f[0])} />
            <Notice>{t('Modelo MODNet de código abierto en tu dispositivo (~25 MB, una vez). Funciona mejor con personas.', 'Open-source MODNet model on your device (~25 MB, once). Works best with people.')}</Notice>
          </>
        )}
        {busy && <Progress value={null} label={busy} />}
        <ErrorText error={error} />
      </div>
      {tab === 'stock' && stock.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stock.map((s) => (
            <button key={s.url} className="group relative overflow-hidden rounded-xl bg-panel2" onClick={async () => { setBusy(t('Descargando…', 'Downloading…')); try { const r = await fetchStock(s); add(r.blob, r.credit); } catch (e) { setError((e as Error).message); } finally { setBusy(null); } }}>
              <img src={s.thumb} alt={s.title} className="aspect-square w-full object-cover" loading="lazy" />
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-2 py-1 text-[10px]">{s.license} · {s.creator}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {images.map((im, i) => (
          <div key={im.url} className="card overflow-hidden">
            <img src={im.url} alt="" className="w-full bg-[repeating-conic-gradient(#222_0_25%,#333_0_50%)] bg-[length:16px_16px] object-contain" />
            <div className="space-y-2 p-2">
              {im.credit && <p className="line-clamp-2 text-[10px] text-muted">{im.credit}</p>}
              <div className="flex gap-1.5">
                <button className="btn-ghost btn-sm" onClick={() => downloadBlob(im.blob, `imagen-${i + 1}.${im.blob.type.includes('png') ? 'png' : 'jpg'}`)}><Download className="size-3.5" /></button>
                <button className="btn-ghost btn-sm" disabled={im.saved} onClick={async () => { await addMedia(im.blob, prompt.slice(0, 40) || 'Imagen', 'image', { credit: im.credit }); setImages((x) => x.map((y, j) => (j === i ? { ...y, saved: true } : y))); }}><Save className="size-3.5" /></button>
                <button className="btn-ghost btn-sm" title={t('Quitar fondo', 'Remove BG')} onClick={() => removeBg(new File([im.blob], 'img'))}><Eraser className="size-3.5" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
