import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { TOOLS } from '../lib/tools';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { listProjects } from '../lib/db';
import type { Project } from '../lib/project';

export function Dashboard() {
  const { lang, t } = useI18n();
  const { account } = useAuth();
  const [recent, setRecent] = useState<Project[]>([]);
  useEffect(() => { listProjects().then((p) => setRecent(p.slice(0, 4))); }, []);
  const [first, ...rest] = TOOLS;
  return (
    <div>
      <div className="mb-8">
        <p className="text-sm text-muted">{t('Hola', 'Hi')}, {account?.name} 👋</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{t('¿Qué vamos a crear hoy?', 'What are we creating today?')}</h1>
      </div>
      <Link to={first.path} className="card group mb-4 flex flex-col gap-4 overflow-hidden bg-gradient-to-br from-brand/25 via-panel to-panel p-6 hover:border-brand sm:flex-row sm:items-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-brand text-ink"><first.icon className="size-7" /></div>
        <div className="flex-1">
          <div className="text-xl font-bold">{lang === 'es' ? first.es : first.en}</div>
          <div className="text-sm text-muted">{lang === 'es' ? first.descEs : first.descEn}</div>
        </div>
        <span className="btn-primary self-start sm:self-auto">{t('Empezar', 'Start')}<ArrowRight className="size-4" /></span>
      </Link>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map((tool, i) => (
          <Link key={tool.path} to={tool.path} className="card group flex gap-4 p-4 transition hover:border-brand/60">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-panel2 text-brand group-hover:bg-brand group-hover:text-ink"><tool.icon className="size-5" /></div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-semibold"><span className="text-xs text-muted">{i + 2}.</span>{lang === 'es' ? tool.es : tool.en}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-muted">{lang === 'es' ? tool.descEs : tool.descEn}</div>
            </div>
          </Link>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="mt-10">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">{t('Proyectos recientes', 'Recent projects')}</h2><Link to="/projects" className="text-sm text-brand">{t('Ver todos', 'See all')}</Link></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {recent.map((p) => (
              <Link key={p.id} to={`/editor/${p.id}`} className="card overflow-hidden hover:border-brand/60">
                <div className="flex aspect-video items-center justify-center bg-black">{p.thumb ? <img src={p.thumb} alt="" className="size-full object-contain" /> : <span className="text-xs text-muted">{p.aspect}</span>}</div>
                <div className="truncate px-3 py-2 text-sm">{p.name}</div>
              </Link>
            ))}
          </div>
        </div>
      )}
      <p className="mt-10 text-center text-xs text-muted">{t('Todo se procesa con IA de código abierto en tu dispositivo. Sin créditos, sin suscripciones.', 'Everything runs with open-source AI on your device. No credits, no subscriptions.')} <Link to="/settings" className="text-brand">{t('Ver motores y requisitos', 'See engines & requirements')}</Link></p>
    </div>
  );
}
