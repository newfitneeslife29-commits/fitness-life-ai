import { useState } from 'react';
import { getLlmSettings, setLlmSettings, type LlmSettings } from '../lib/ai/llm';
import { useI18n } from '../lib/i18n';
import { Segmented, Notice } from './ui';

/** Chooses which free text-AI engine to use. */
export function LlmPicker({ onChange }: { onChange?: (s: LlmSettings) => void }) {
  const { t } = useI18n();
  const [s, setS] = useState(getLlmSettings);
  const set = (p: Partial<LlmSettings>) => { const n = { ...s, ...p }; setS(n); setLlmSettings(n); onChange?.(n); };
  return (
    <div className="space-y-2">
      <span className="label">{t('Motor de IA', 'AI engine')}</span>
      <Segmented value={s.provider} onChange={(provider) => set({ provider })} options={[
        { value: 'auto', label: t('Automático (recomendado)', 'Automatic (recommended)') },
        { value: 'cloud', label: t('IA en la nube gratis', 'Free cloud AI') },
        { value: 'browser', label: t('IA en el navegador', 'In-browser AI') },
        { value: 'ollama', label: 'Ollama (PC)' },
        { value: 'templates', label: t('Plantillas sin conexión', 'Offline templates') },
      ]} />
      {(s.provider === 'auto' || s.provider === 'cloud') && <Notice>{t('Escribe guiones e ideas sobre exactamente lo que pides, con datos reales, usando modelos abiertos gratuitos de Pollinations.ai (sin cuenta). Tiene límite de velocidad; en automático, si no responde, usa la IA de tu dispositivo cuando es posible.', 'Writes scripts and ideas about exactly what you ask, with real facts, using free open models from Pollinations.ai (no account). Rate-limited; in automatic mode, if it does not respond, it uses on-device AI when possible.')}</Notice>}
      {s.provider === 'templates' && <Notice tone="warn">{t('Sin conexión: solo da una estructura genérica, no contenido real sobre tu tema. Úsalo únicamente si no tienes internet, o pega tu propio guion.', 'Offline: only gives a generic structure, not real content about your topic. Use it only without internet, or paste your own script.')}</Notice>}
      {s.provider === 'browser' && (
        <Notice>
          {t('Qwen2.5 (código abierto) corre en tu dispositivo. Descarga única de ~0,5 GB (modelo normal) o ~1,2 GB (avanzado). Más rápido con WebGPU (Chrome/Edge recientes); en teléfonos puede tardar.', 'Qwen2.5 (open source) runs on your device. One-time download of ~0.5 GB (standard) or ~1.2 GB (advanced). Fastest with WebGPU (recent Chrome/Edge); slower on phones.')}
          <label className="mt-2 flex items-center gap-2 text-white"><input type="checkbox" checked={s.big} onChange={(e) => set({ big: e.target.checked })} />{t('Modelo avanzado (mejor calidad, 1,5B)', 'Advanced model (better quality, 1.5B)')}</label>
        </Notice>
      )}
      {s.provider === 'ollama' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input" value={s.ollamaUrl} onChange={(e) => set({ ollamaUrl: e.target.value })} placeholder="http://localhost:11434" />
          <input className="input" value={s.ollamaModel} onChange={(e) => set({ ollamaModel: e.target.value })} placeholder="llama3.2" />
          <div className="sm:col-span-2"><Notice>{t('Usa cualquier modelo abierto en tu computadora con Ollama (gratis). Inícialo con OLLAMA_ORIGINS="*" para permitir esta página.', 'Use any open model on your computer with Ollama (free). Start it with OLLAMA_ORIGINS="*" to allow this page.')}</Notice></div>
        </div>
      )}
    </div>
  );
}
