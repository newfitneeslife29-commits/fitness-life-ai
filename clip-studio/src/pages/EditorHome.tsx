import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { newProject, type Aspect, type Project } from '../lib/project';
import { listProjects, saveProject } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { PageHeader } from '../components/ui';

export default function EditorHome() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => { listProjects().then(setProjects); }, []);
  const create = async (a: Aspect) => { const p = newProject(t('Proyecto sin título', 'Untitled project'), a); await saveProject(p); nav(`/editor/${p.id}`); };
  return (
    <div>
      <PageHeader title={t('Editor de video', 'Video editor')} desc={t('Crea un proyecto nuevo o continúa uno guardado.', 'Start a new project or continue a saved one.')} />
      <div className="grid gap-3 sm:grid-cols-3">
        {([['9:16', t('Vertical (TikTok, Reels, Shorts)', 'Vertical (TikTok, Reels, Shorts)')], ['16:9', t('Horizontal (YouTube)', 'Landscape (YouTube)')], ['1:1', t('Cuadrado (feed)', 'Square (feed)')]] as [Aspect, string][]).map(([a, l]) => (
          <button key={a} onClick={() => create(a)} className="card flex items-center gap-4 p-5 text-left hover:border-brand">
            <div className="flex size-12 items-center justify-center rounded-xl bg-brand text-ink"><Plus className="size-6" /></div>
            <div><div className="font-bold">{a}</div><div className="text-xs text-muted">{l}</div></div>
          </button>
        ))}
      </div>
      {projects.length > 0 && <h2 className="mb-3 mt-8 font-bold">{t('Continuar', 'Continue')}</h2>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {projects.map((p) => (
          <Link key={p.id} to={`/editor/${p.id}`} className="card overflow-hidden hover:border-brand/60">
            <div className="flex aspect-video items-center justify-center bg-black">{p.thumb ? <img src={p.thumb} alt="" className="size-full object-contain" /> : <span className="text-xs text-muted">{p.aspect}</span>}</div>
            <div className="truncate px-3 py-2 text-sm">{p.name}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
