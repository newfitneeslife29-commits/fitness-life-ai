import { useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Home, Menu, X, Settings, LogOut, Globe } from 'lucide-react';
import { TOOLS } from '../lib/tools';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
      <img src="./icon.svg" alt="" className="size-8" />
      <span>AI Clip <span className="text-brand">Studio</span></span>
    </Link>
  );
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { lang, t } = useI18n();
  const item = 'flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition';
  return (
    <nav className="space-y-0.5">
      <NavLink to="/" end onClick={onNavigate} className={({ isActive }) => `${item} ${isActive ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-panel2 hover:text-white'}`}><Home className="size-4" />{t('Panel principal', 'Dashboard')}</NavLink>
      {TOOLS.map((tool) => (
        <NavLink key={tool.path} to={tool.path} onClick={onNavigate} className={({ isActive }) => `${item} ${isActive ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-panel2 hover:text-white'}`}>
          <tool.icon className="size-4" />{lang === 'es' ? tool.es : tool.en}
        </NavLink>
      ))}
      <NavLink to="/settings" onClick={onNavigate} className={({ isActive }) => `${item} ${isActive ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-panel2 hover:text-white'}`}><Settings className="size-4" />{t('Motores y ajustes', 'Engines & settings')}</NavLink>
    </nav>
  );
}

function UserBox() {
  const { account, signOut } = useAuth();
  const { lang, setLang, t } = useI18n();
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-panel2 hover:text-white" onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>
        <Globe className="size-4" />{lang === 'es' ? 'English' : 'Español'}
      </button>
      {account && (
        <div className="flex items-center justify-between rounded-xl bg-panel2 px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{account.name}</div>
            <div className="truncate text-[11px] text-muted">{account.mode === 'cloud' ? account.email : t('Cuenta local en este dispositivo', 'Local account on this device')}</div>
          </div>
          <button onClick={signOut} className="rounded-lg p-1.5 text-muted hover:text-white" title={t('Cerrar sesión', 'Sign out')}><LogOut className="size-4" /></button>
        </div>
      )}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const full = loc.pathname.startsWith('/editor/');
  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-ink p-4 lg:flex">
        <Logo />
        <div className="flex-1"><Nav /></div>
        <UserBox />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/90 px-4 py-3 backdrop-blur lg:hidden" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
          <Logo />
          <button className="rounded-lg p-2 hover:bg-panel2" onClick={() => setOpen(true)} aria-label="Menú"><Menu className="size-5" /></button>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 bg-black/70 lg:hidden" onClick={() => setOpen(false)}>
            <div className="flex h-full w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-ink p-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between"><Logo /><button onClick={() => setOpen(false)} className="p-1.5" aria-label="Cerrar"><X className="size-5" /></button></div>
              <div className="flex-1"><Nav onNavigate={() => setOpen(false)} /></div>
              <UserBox />
            </div>
          </div>
        )}
        <main className={full ? 'flex-1' : 'mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8'}>{children}</main>
      </div>
    </div>
  );
}
