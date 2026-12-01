import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Copy, Download, Upload, CloudDownload } from 'lucide-react';
import { deleteMedia, deleteProject, listProjects, saveProject, storageEstimate, getMediaBlob } from '../lib/db';
import type { Project } from '../lib/project';
import { cloudProjects, useAuth, cloudEnabled } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { downloadBlob, slug, uid } from '../lib/util';
import { PageHeader, useMediaLibrary, MediaThumb, fmtBytes, Notice } from '../components/ui';

export default function Projects() {
  const { t } = useI18n();
  const { account } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const media = useMediaLibrary();
  const reload = () => listProjects().then(setProjects);
  useEffect(() => { reload(); storageEstimate().then(setUsage); }, [media.length]);

  async function restoreCloud() {
    const remote = await cloudProjects(account);
    for (const p of remote) await saveProject(p);
    reload();
  }

  return (
    <div>
      <PageHeader title={t('Mis proyectos', 'My projects')} desc={t('Se guardan automáticamente en este dispositivo mientras editas.', 'Saved automatically on this device while you edit.')}>
        <label className="btn-ghost cursor-pointer"><Upload className="size-4" />{t('Importar', 'Import')}<input type="file" accept=".json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const p = JSON.parse(await f.text()) as Project; await saveProject({ ...p, id: uid() }); reload(); } }} /></label>
        {cloudEnabled && account?.mode === 'cloud' && <button className="btn-ghost" onClick={restoreCloud}><CloudDownload className="size-4" />{t('Traer de la nube', 'Restore from cloud')}</button>}
      </PageHeader>
      {usage && <p className="mb-4 text-xs text-muted">{t('Espacio usado', 'Storage used')}: {fmtBytes(usage.usage)} {t('de', 'of')} {fmtBytes(usage.quota)}</p>}
      {!projects.length && <Notice>{t('Aún no tienes proyectos. Crea uno con “Crear video con IA”, el extractor de clips o el editor.', 'No projects yet. Make one with “Create AI video”, the clip extractor or the editor.')}</Notice>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {projects.map((p) => (
          <div key={p.id} className="card overflow-hidden">
            <Link to={`/editor/${p.id}`} className="flex aspect-video items-center justify-center bg-black">{p.thumb ? <img src={p.thumb} alt="" className="size-full object-contain" /> : <span className="text-xs text-muted">{p.aspect}</span>}</Link>
            <div className="p-3">
              <div className="truncate text-sm font-semibold">{p.name}</div>
              <div className="text-[11px] text-muted">{p.aspect} · {new Date(p.updatedAt).toLocaleString()}</div>
              <div className="mt-2 flex gap-1">
                <button className="btn-ghost btn-sm" title={t('Duplicar', 'Duplicate')} onClick={async () => { await saveProject({ ...structuredClone(p), id: uid(), name: `${p.name} (2)`, updatedAt: Date.now() }); reload(); }}><Copy className="size-3.5" /></button>
                <button className="btn-ghost btn-sm" title="JSON" onClick={() => downloadBlob(new Blob([JSON.stringify(p)], { type: 'application/json' }), `${slug(p.name)}.json`)}><Download className="size-3.5" /></button>
                <button className="btn-ghost btn-sm" title={t('Eliminar', 'Delete')} onClick={async () => { if (confirm(t('¿Eliminar este proyecto?', 'Delete this project?'))) { await deleteProject(p.id); reload(); } }}><Trash2 className="size-3.5" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <h2 className="mb-3 mt-10 text-lg font-bold">{t('Biblioteca de archivos', 'File library')} ({media.length})</h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
        {media.map((m) => (
          <div key={m.id} className="overflow-hidden rounded-xl border border-line bg-panel2">
            <MediaThumb m={m} />
            <div className="p-1.5">
              <div className="truncate text-[11px]" title={m.credit ?? m.name}>{m.name}</div>
              <div className="flex items-center justify-between text-[10px] text-muted">
                <span>{fmtBytes(m.size)}</span>
                <span className="flex">
                  <button className="p-1 hover:text-white" onClick={async () => { const b = await getMediaBlob(m.id); if (b) downloadBlob(b, m.name.includes('.') ? m.name : `${slug(m.name)}.${b.type.split('/')[1]?.split(';')[0] || 'bin'}`); }}><Download className="size-3" /></button>
                  <button className="p-1 hover:text-red-300" onClick={async () => { if (confirm(t('¿Eliminar archivo? Los proyectos que lo usan lo perderán.', 'Delete file? Projects using it will lose it.'))) await deleteMedia(m.id); }}><Trash2 className="size-3" /></button>
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
