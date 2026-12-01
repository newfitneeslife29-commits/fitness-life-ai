import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2, Info, X, Upload, Check } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { addMedia, listMedia, onMediaChange, type MediaItem, type MediaKind } from '../lib/db';

export function PageHeader({ title, desc, children }: { title: string; desc?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {desc && <p className="mt-1 max-w-2xl text-sm text-muted">{desc}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Progress({ value, label, sub }: { value: number | null; label?: string; sub?: string }) {
  return (
    <div className="space-y-1.5" role="status">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-2 font-medium"><Loader2 className="size-3.5 animate-spin text-brand" />{label}</span>
          {value !== null && <span className="tabular-nums text-muted">{Math.round(value * 100)}%</span>}
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-panel2">
        <div className={`h-full rounded-full bg-brand transition-[width] duration-300 ${value === null ? 'w-1/3 animate-pulse' : ''}`} style={value !== null ? { width: `${Math.max(2, value * 100)}%` } : undefined} />
      </div>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'error' | 'ok' }) {
  const c = tone === 'error' ? 'border-red-500/40 bg-red-500/10 text-red-200' : tone === 'warn' ? 'border-amber-400/40 bg-amber-400/10 text-amber-100' : tone === 'ok' ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100' : 'border-line bg-panel2 text-muted';
  const Icon = tone === 'ok' ? Check : Info;
  return <div className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${c}`}><Icon className="mt-0.5 size-4 shrink-0" /><div>{children}</div></div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>;
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-panel2 p-1">
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${o.value === value ? 'bg-brand text-ink' : 'text-muted hover:text-white'}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.01, onChange, format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs text-muted"><span>{label}</span><span className="tabular-nums text-white">{format ? format(value) : value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className={`card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="rounded-lg p-1.5 text-muted hover:bg-panel2 hover:text-white" onClick={onClose} aria-label="Cerrar"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function FileDrop({ accept, onFiles, label, multiple }: { accept: string; onFiles: (f: File[]) => void; label: string; multiple?: boolean }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = Array.from(e.dataTransfer.files); if (f.length) onFiles(f); }}
      onClick={() => ref.current?.click()}
      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${over ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/50'}`}
    >
      <Upload className="size-7 text-brand" />
      <span className="text-sm font-medium">{label}</span>
      <input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) onFiles(f); e.target.value = ''; }} />
    </div>
  );
}

export function useMediaLibrary() {
  const [items, setItems] = useState<MediaItem[]>([]);
  useEffect(() => {
    const load = () => listMedia().then(setItems);
    load();
    return onMediaChange(load);
  }, []);
  return items;
}

/** Choose a file from the library or upload a new one. */
export function MediaPicker({ kinds, onPick, open, onClose }: { kinds: MediaKind[]; onPick: (m: MediaItem) => void; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const items = useMediaLibrary().filter((m) => kinds.includes(m.kind));
  const accept = kinds.map((k) => (k === 'model3d' ? '.glb,.gltf,.obj' : `${k}/*`)).join(',');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={t('Elegir archivo', 'Choose file')} wide>
      <FileDrop accept={accept} multiple label={busy ? t('Importando…', 'Importing…') : t('Sube archivos o arrástralos aquí', 'Upload files or drop them here')} onFiles={async (files) => {
        setBusy(true);
        try { for (const f of files) { const m = await addMedia(f, f.name, 'upload'); if (files.length === 1) { onPick(m); onClose(); } } } finally { setBusy(false); }
      }} />
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {items.map((m) => (
          <button key={m.id} className="group overflow-hidden rounded-xl border border-line bg-panel2 text-left hover:border-brand" onClick={() => { onPick(m); onClose(); }}>
            <MediaThumb m={m} />
            <div className="truncate px-2 py-1.5 text-[11px]">{m.name}</div>
          </button>
        ))}
      </div>
      {!items.length && <p className="mt-4 text-center text-xs text-muted">{t('Tu biblioteca está vacía.', 'Your library is empty.')}</p>}
    </Modal>
  );
}

export function MediaThumb({ m, className = 'aspect-video' }: { m: MediaItem; className?: string }) {
  return (
    <div className={`relative flex items-center justify-center bg-black ${className}`}>
      {m.thumb ? <img src={m.thumb} alt="" className="size-full object-cover" /> : <span className="text-2xl">{m.kind === 'audio' ? '🎵' : m.kind === 'model3d' ? '🧊' : '🎞️'}</span>}
      {m.duration ? <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] tabular-nums">{Math.round(m.duration)}s</span> : null}
    </div>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? <Notice tone="error">{error}</Notice> : null;
}

export const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);

/** Text for an AI download/run progress event. */
export function aiProgressLabel(p: { loaded: number; total: number; stage: string }, t: (es: string, en: string) => string) {
  if (p.stage === 'running') return t('Procesando con IA en tu dispositivo…', 'Processing with AI on your device…');
  if (p.stage === 'synth') return t('Generando voz…', 'Generating voice…');
  return t(`Descargando modelo (${fmtBytes(p.loaded)} de ${fmtBytes(p.total)}) — solo la primera vez`, `Downloading model (${fmtBytes(p.loaded)} of ${fmtBytes(p.total)}) — first time only`);
}
