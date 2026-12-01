import type { Clip, MediaClip, TextClip, TransitionType, Filters } from '../lib/project';
import { FILTER_PRESETS, defaultFilters } from '../lib/project';
import { useI18n } from '../lib/i18n';
import { Slider, Segmented } from './ui';

const FONTS = ['Inter', 'Arial', 'Georgia', 'Impact', 'Courier New', 'Trebuchet MS', 'Times New Roman', 'Verdana'];
const TRANSITIONS: TransitionType[] = ['none', 'fade', 'zoom', 'slide-left', 'slide-up', 'wipe', 'blur'];

export function Inspector({ clip, onChange }: { clip: Clip; onChange: (c: Clip, history?: boolean) => void }) {
  const { t } = useI18n();
  const set = (p: Partial<Clip>, history = false) => onChange({ ...clip, ...p } as Clip, history);
  const num = (v: number) => Math.round(v * 100) / 100;
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-muted">{t('Inicio (s)', 'Start (s)')}<input type="number" step={0.1} className="input mt-1" value={num(clip.start)} onChange={(e) => set({ start: Math.max(0, Number(e.target.value)) }, true)} /></label>
        <label className="text-[11px] text-muted">{t('Duración (s)', 'Duration (s)')}<input type="number" step={0.1} className="input mt-1" value={num(clip.duration)} onChange={(e) => set({ duration: Math.max(0.2, Number(e.target.value)) }, true)} /></label>
      </div>
      {clip.type !== 'audio' && (
        <div>
          <span className="label">{t('Transición de entrada', 'In transition')}</span>
          <select className="input" value={clip.transition?.type ?? 'none'} onChange={(e) => set({ transition: { type: e.target.value as TransitionType, duration: clip.transition?.duration ?? 0.5 } }, true)}>
            {TRANSITIONS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          {clip.transition && clip.transition.type !== 'none' && <div className="mt-2"><Slider label={t('Duración', 'Duration')} value={clip.transition.duration} min={0.1} max={2} onChange={(d) => set({ transition: { ...clip.transition!, duration: d } })} format={(v) => `${v.toFixed(1)} s`} /></div>}
        </div>
      )}
      {clip.type === 'text' ? <TextInspector clip={clip} onChange={(c, h) => onChange(c, h)} /> : <MediaInspector clip={clip as MediaClip} onChange={(c, h) => onChange(c, h)} />}
    </div>
  );
}

function MediaInspector({ clip, onChange }: { clip: MediaClip; onChange: (c: MediaClip, history?: boolean) => void }) {
  const { t } = useI18n();
  const set = (p: Partial<MediaClip>, h = false) => onChange({ ...clip, ...p }, h);
  const setF = (p: Partial<Filters>) => set({ filters: { ...clip.filters, ...p } });
  const visual = clip.type !== 'audio';
  return (
    <>
      {clip.type !== 'image' && (
        <>
          <Slider label={t('Velocidad', 'Speed')} value={clip.speed} min={0.25} max={4} step={0.05} onChange={(speed) => set({ speed, duration: (clip.duration * clip.speed) / speed })} format={(v) => `${v.toFixed(2)}×`} />
          <Slider label={t('Volumen', 'Volume')} value={clip.volume} min={0} max={2} onChange={(volume) => set({ volume })} format={(v) => `${Math.round(v * 100)}%`} />
          <label className="text-[11px] text-muted">{t('Recorte inicial en el archivo (s)', 'Trim into source (s)')}<input type="number" step={0.1} className="input mt-1" value={Math.round(clip.offset * 100) / 100} onChange={(e) => set({ offset: Math.max(0, Number(e.target.value)) }, true)} /></label>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Slider label={t('Aparecer', 'Fade in')} value={clip.fadeIn} min={0} max={3} step={0.1} onChange={(fadeIn) => set({ fadeIn })} format={(v) => `${v.toFixed(1)}s`} />
        <Slider label={t('Desvanecer', 'Fade out')} value={clip.fadeOut} min={0} max={3} step={0.1} onChange={(fadeOut) => set({ fadeOut })} format={(v) => `${v.toFixed(1)}s`} />
      </div>
      {visual && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={clip.fit} onChange={(fit) => set({ fit }, true)} options={[{ value: 'cover', label: t('Llenar', 'Fill') }, { value: 'contain', label: t('Ajustar', 'Fit') }]} />
            <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={!!clip.box} onChange={(e) => set({ box: e.target.checked ? { x: 0.55, y: 0.06, w: 0.4, h: 0.28 } : undefined }, true)} />{t('Imagen en imagen', 'Picture in picture')}</label>
            <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={!!clip.kenBurns} onChange={(e) => set({ kenBurns: e.target.checked ? { from: { x: 0.5, y: 0.5, scale: 1 }, to: { x: 0.5, y: 0.45, scale: 1.2 } } : undefined }, true)} />{t('Movimiento de cámara', 'Camera move')}</label>
          </div>
          {clip.box && (
            <div className="grid grid-cols-2 gap-3">
              <Slider label="X" value={clip.box.x} min={0} max={1} onChange={(x) => set({ box: { ...clip.box!, x } })} />
              <Slider label="Y" value={clip.box.y} min={0} max={1} onChange={(y) => set({ box: { ...clip.box!, y } })} />
              <Slider label={t('Ancho', 'Width')} value={clip.box.w} min={0.1} max={1} onChange={(w) => set({ box: { ...clip.box!, w } })} />
              <Slider label={t('Alto', 'Height')} value={clip.box.h} min={0.1} max={1} onChange={(h) => set({ box: { ...clip.box!, h } })} />
            </div>
          )}
          <Slider label={t('Opacidad', 'Opacity')} value={clip.opacity ?? 1} min={0} max={1} onChange={(opacity) => set({ opacity })} format={(v) => `${Math.round(v * 100)}%`} />
          <div>
            <span className="label">{t('Filtros', 'Filters')}</span>
            <div className="mb-3 flex flex-wrap gap-1.5">{Object.keys(FILTER_PRESETS).map((k) => <button key={k} className="chip" onClick={() => set({ filters: { ...defaultFilters(), ...FILTER_PRESETS[k] } }, true)}>{k}</button>)}</div>
            <div className="grid grid-cols-2 gap-3">
              <Slider label={t('Brillo', 'Brightness')} value={clip.filters.brightness} min={0.3} max={2} onChange={(brightness) => setF({ brightness })} format={(v) => v.toFixed(2)} />
              <Slider label={t('Contraste', 'Contrast')} value={clip.filters.contrast} min={0.3} max={2} onChange={(contrast) => setF({ contrast })} format={(v) => v.toFixed(2)} />
              <Slider label={t('Saturación', 'Saturation')} value={clip.filters.saturation} min={0} max={3} onChange={(saturation) => setF({ saturation })} format={(v) => v.toFixed(2)} />
              <Slider label={t('Desenfoque', 'Blur')} value={clip.filters.blur} min={0} max={20} step={0.5} onChange={(blur) => setF({ blur })} />
              <Slider label={t('Blanco y negro', 'Grayscale')} value={clip.filters.grayscale} min={0} max={1} onChange={(grayscale) => setF({ grayscale })} format={(v) => v.toFixed(2)} />
              <Slider label="Sepia" value={clip.filters.sepia} min={0} max={1} onChange={(sepia) => setF({ sepia })} format={(v) => v.toFixed(2)} />
              <Slider label={t('Matiz', 'Hue')} value={clip.filters.hue} min={-180} max={180} step={1} onChange={(hue) => setF({ hue })} format={(v) => `${v}°`} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function TextInspector({ clip, onChange }: { clip: TextClip; onChange: (c: TextClip, history?: boolean) => void }) {
  const { t } = useI18n();
  const s = clip.style;
  const set = (p: Partial<TextClip['style']>, h = false) => onChange({ ...clip, style: { ...s, ...p } }, h);
  return (
    <>
      <textarea className="input min-h-20" value={clip.text} onChange={(e) => onChange({ ...clip, text: e.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        <select className="input" value={s.font} onChange={(e) => set({ font: e.target.value }, true)}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
        <select className="input" value={s.anim} onChange={(e) => set({ anim: e.target.value as TextClip['style']['anim'] }, true)}>{['none', 'fade', 'pop', 'slide-up', 'typewriter'].map((a) => <option key={a}>{a}</option>)}</select>
      </div>
      <Slider label={t('Tamaño', 'Size')} value={s.size} min={20} max={200} step={1} onChange={(size) => set({ size })} />
      <div className="grid grid-cols-2 gap-3">
        <Slider label="X" value={s.x} min={0} max={1} onChange={(x) => set({ x })} />
        <Slider label="Y" value={s.y} min={0} max={1} onChange={(y) => set({ y })} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-[11px] text-muted">
        <label>{t('Color', 'Color')}<input type="color" className="mt-1 h-9 w-full rounded-lg bg-panel2" value={s.color} onChange={(e) => set({ color: e.target.value })} /></label>
        <label>{t('Borde', 'Outline')}<input type="color" className="mt-1 h-9 w-full rounded-lg bg-panel2" value={s.stroke || '#000000'} onChange={(e) => set({ stroke: e.target.value })} /></label>
        <label>{t('Fondo', 'Background')}<input type="color" className="mt-1 h-9 w-full rounded-lg bg-panel2" value={s.bg && s.bg.startsWith('#') ? s.bg : '#000000'} onChange={(e) => set({ bg: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <Segmented value={s.align} onChange={(align) => set({ align }, true)} options={[{ value: 'left', label: '⇤' }, { value: 'center', label: '↔' }, { value: 'right', label: '⇥' }]} />
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!s.bg} onChange={(e) => set({ bg: e.target.checked ? 'rgba(0,0,0,0.55)' : '' }, true)} />{t('Caja', 'Box')}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={s.shadow} onChange={(e) => set({ shadow: e.target.checked }, true)} />{t('Sombra', 'Shadow')}</label>
      </div>
      <Slider label={t('Grosor del borde', 'Outline width')} value={s.strokeWidth} min={0} max={16} step={1} onChange={(strokeWidth) => set({ strokeWidth })} />
    </>
  );
}
