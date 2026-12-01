import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { PageHeader, Notice } from '../components/ui';
import { LlmPicker } from '../components/LlmPicker';
import { ImageSourcePicker } from './CreateVideo';
import { getImageSettings } from '../lib/ai/images';
import { supportsExport } from '../lib/render/export';
import { cloudEnabled } from '../lib/auth';

const ENGINES = [
  ['Transcripción', 'Transcription', 'Whisper (OpenAI, MIT) vía Transformers.js', 'MIT / Apache-2.0', 'tiny 40 MB · base 80 MB'],
  ['Texto (ideas y guiones)', 'Text (ideas & scripts)', 'Qwen2.5 Instruct 0.5B / 1.5B, Ollama o plantillas', 'Apache-2.0', '0,5–1,2 GB'],
  ['Voz', 'Voice', 'Piper TTS + espeak-ng (rhasspy/piper-voices)', 'MIT / GPL (espeak) · voces CC/Dominio público', '60–115 MB por voz'],
  ['Codificación de video', 'Video encoding', 'WebCodecs del navegador + Mediabunny (MP4)', 'MPL-2.0', '—'],
  ['Imágenes con IA', 'AI images', 'Pollinations.ai (FLUX) o Stable Diffusion local', 'Gratis / modelos abiertos', '—'],
  ['Fotos libres', 'Free photos', 'Openverse (Creative Commons)', 'CC, con crédito', '—'],
  ['Música y efectos', 'Music & SFX', 'Compositor y sintetizador propios (Web Audio)', 'Tuyo, uso comercial', '—'],
  ['Seguimiento de rostros', 'Face tracking', 'MediaPipe Face Detector', 'Apache-2.0', '~1 MB'],
  ['Quitar fondo', 'Background removal', 'MODNet', 'Apache-2.0', '~25 MB'],
  ['Profundidad 3D', '3D depth', 'Depth Anything V2 Small', 'Apache-2.0', '~100 MB'],
  ['Traducción', 'Translation', 'OPUS-MT (Helsinki-NLP)', 'CC-BY-4.0', '~75 MB'],
  ['3D', '3D', 'Three.js (visor y exportadores GLB/GLTF/OBJ)', 'MIT', '—'],
];

export default function SettingsPage() {
  const { t, lang } = useI18n();
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [img, setImg] = useState(getImageSettings);
  useEffect(() => { (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().then((a) => setGpu(!!a)).catch(() => setGpu(false)) ?? setGpu(false); }, []);
  return (
    <div>
      <PageHeader title={t('Motores y ajustes', 'Engines & settings')} desc={t('Todo lo que usa AI Clip Studio es gratuito y de código abierto, o un servicio gratuito sin cuenta. Nada te pedirá créditos.', 'Everything AI Clip Studio uses is free and open source, or a free service with no account. Nothing asks you for credits.')} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Notice tone={supportsExport() ? 'ok' : 'error'}>{t('Exportar video (WebCodecs)', 'Video export (WebCodecs)')}: {supportsExport() ? t('disponible', 'available') : t('no disponible en este navegador', 'not available in this browser')}</Notice>
        <Notice tone={gpu ? 'ok' : 'warn'}>WebGPU: {gpu === null ? '…' : gpu ? t('disponible (IA más rápida)', 'available (faster AI)') : t('no disponible; la IA usa la CPU (más lenta)', 'not available; AI uses the CPU (slower)')}</Notice>
        <Notice tone={cloudEnabled ? 'ok' : 'info'}>{t('Cuentas en la nube', 'Cloud accounts')}: {cloudEnabled ? 'Supabase' : t('modo local (configura Supabase para activarlas)', 'local mode (configure Supabase to enable)')}</Notice>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-5 p-5"><LlmPicker /><ImageSourcePicker value={img} onChange={setImg} /></div>
        <div className="card space-y-3 p-5 text-sm">
          <h2 className="font-bold">{t('Requisitos y límites honestos', 'Honest requirements & limits')}</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>{t('Navegador recomendado: Chrome o Edge recientes en computadora. Safari 17+ y Firefox recientes también funcionan.', 'Recommended: recent Chrome or Edge on desktop. Safari 17+ and recent Firefox also work.')}</li>
            <li>{t('Los modelos se descargan una vez y quedan guardados; el primer uso de cada herramienta tarda más.', 'Models download once and stay cached; the first use of each tool takes longer.')}</li>
            <li>{t('En teléfonos, transcribir videos largos y la IA de texto pueden ser lentos. Usa el modo “Rápido” o una computadora.', 'On phones, long transcriptions and text AI can be slow. Use “Fast” mode or a computer.')}</li>
            <li>{t('Pollinations es un servicio gratuito con límite de velocidad: si se satura, se usan fotos libres o arte generado automáticamente.', 'Pollinations is a free, rate-limited service: if busy, free photos or generated art are used automatically.')}</li>
            <li>{t('El espacio depende de tu navegador (normalmente varios GB). Borra archivos que no uses en “Mis proyectos”.', 'Space depends on your browser (usually several GB). Delete unused files in “My projects”.')}</li>
            <li>{t('No se descargan videos de YouTube, TikTok, Instagram u otras plataformas: sube tus propios archivos.', 'Videos are not downloaded from YouTube, TikTok, Instagram or other platforms: upload your own files.')}</li>
          </ul>
        </div>
      </div>
      <div className="card mt-6 overflow-x-auto p-5">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="text-muted"><tr><th className="pb-2">{t('Función', 'Feature')}</th><th className="pb-2">{t('Motor', 'Engine')}</th><th className="pb-2">{t('Licencia', 'License')}</th><th className="pb-2">{t('Descarga', 'Download')}</th></tr></thead>
          <tbody>{ENGINES.map((e) => <tr key={e[0]} className="border-t border-line"><td className="py-2 pr-3 font-medium">{lang === 'es' ? e[0] : e[1]}</td><td className="pr-3">{e[2]}</td><td className="pr-3 text-muted">{e[3]}</td><td className="text-muted">{e[4]}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
