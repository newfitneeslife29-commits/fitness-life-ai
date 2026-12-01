import { EMOTIONS, VOICES, type Emotion } from '../lib/ai/tts';
import { useI18n, type Lang } from '../lib/i18n';
import { Slider, Segmented } from './ui';

export interface VoiceSettings { voiceId: string; speed: number; pitch: number; emotion: Emotion }
export const defaultVoice = (lang: Lang): VoiceSettings => ({ voiceId: lang === 'es' ? 'es_MX-claude-high' : 'en_US-amy-medium', speed: 1, pitch: 0, emotion: 'neutral' });

export function VoiceControls({ value, onChange, lang, setLang }: { value: VoiceSettings; onChange: (v: VoiceSettings) => void; lang: Lang; setLang?: (l: Lang) => void }) {
  const { t, lang: ui } = useI18n();
  const set = (p: Partial<VoiceSettings>) => onChange({ ...value, ...p });
  return (
    <div className="space-y-4">
      {setLang && <Segmented value={lang} onChange={(l) => { setLang(l); set({ voiceId: defaultVoice(l).voiceId }); }} options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />}
      <div className="grid gap-2 sm:grid-cols-2">
        {VOICES.filter((v) => v.lang === lang).map((v) => (
          <button key={v.id} onClick={() => set({ voiceId: v.id })} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${value.voiceId === v.id ? 'border-brand bg-brand/10' : 'border-line bg-panel2 hover:border-brand/50'}`}>
            <span className="text-xl">{v.gender === 'f' ? '👩' : '👨'}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{v.name} <span className="font-normal text-muted">· {v.gender === 'f' ? t('Femenina', 'Female') : t('Masculina', 'Male')}</span></span>
              <span className="block truncate text-[11px] text-muted">{v.accent} · {v.sizeMb} MB</span>
            </span>
          </button>
        ))}
      </div>
      <div>
        <span className="label">{t('Emoción', 'Emotion')}</span>
        <div className="flex flex-wrap gap-1.5">{EMOTIONS.map((e) => <button key={e.id} onClick={() => set({ emotion: e.id })} className={`chip ${value.emotion === e.id ? 'chip-on' : ''}`}>{e[ui]}</button>)}</div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Slider label={t('Velocidad', 'Speed')} value={value.speed} min={0.6} max={1.6} step={0.05} onChange={(speed) => set({ speed })} format={(v) => `${v.toFixed(2)}×`} />
        <Slider label={t('Tono', 'Pitch')} value={value.pitch} min={-6} max={6} step={0.5} onChange={(pitch) => set({ pitch })} format={(v) => `${v > 0 ? '+' : ''}${v} st`} />
      </div>
    </div>
  );
}
