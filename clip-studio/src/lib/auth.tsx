import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Project } from './project';

// Accounts: Supabase Auth (free tier) when configured; otherwise a local
// profile on this device. Either way every tool works the same.
const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const cloudEnabled = !!(URL_ && KEY_);

let client: Promise<SupabaseClient> | null = null;
export function supabase() {
  client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_!, KEY_!));
  return client;
}

export interface Account { id: string; name: string; email?: string; mode: 'cloud' | 'local' }
interface AuthCtx {
  account: Account | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<void>;
  localSignIn: (name: string) => void;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

const LOCAL_KEY = 'cs-local-account';
const fromUser = (u: User): Account => ({ id: u.id, email: u.email, name: (u.user_metadata?.name as string) || u.email?.split('@')[0] || 'Creador', mode: 'cloud' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let unsub = () => {};
    (async () => {
      try {
        const local = localStorage.getItem(LOCAL_KEY);
        if (local) setAccount(JSON.parse(local));
      } catch { /* ignore */ }
      if (cloudEnabled) {
        const sb = await supabase();
        const { data } = await sb.auth.getSession();
        if (data.session?.user) setAccount(fromUser(data.session.user));
        const sub = sb.auth.onAuthStateChange((_e, s) => { if (s?.user) setAccount(fromUser(s.user)); });
        unsub = () => sub.data.subscription.unsubscribe();
      }
      setReady(true);
    })();
    return () => unsub();
  }, []);

  const value: AuthCtx = {
    account, ready,
    async signIn(email, password) {
      const sb = await supabase();
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setAccount(fromUser(data.user));
    },
    async signUp(email, password, name) {
      const sb = await supabase();
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw error;
      if (data.user && data.session) setAccount(fromUser(data.user));
      else throw new Error('confirm-email');
    },
    localSignIn(name) {
      const a: Account = { id: 'local', name: name.trim() || 'Creador', mode: 'local' };
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(a)); } catch { /* ignore */ }
      setAccount(a);
    },
    async signOut() {
      if (account?.mode === 'cloud') await (await supabase()).auth.signOut();
      try { localStorage.removeItem(LOCAL_KEY); } catch { /* ignore */ }
      setAccount(null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);

/** Backs up the project's edit data (not the media files) to the cloud account. */
export async function syncProjectToCloud(p: Project, account: Account | null) {
  if (!cloudEnabled || account?.mode !== 'cloud') return;
  const sb = await supabase();
  const { thumb: _t, ...data } = p;
  await sb.from('clip_studio_projects').upsert({ id: p.id, user_id: account.id, name: p.name, data, updated_at: new Date(p.updatedAt).toISOString() });
}

export async function cloudProjects(account: Account | null): Promise<Project[]> {
  if (!cloudEnabled || account?.mode !== 'cloud') return [];
  const sb = await supabase();
  const { data } = await sb.from('clip_studio_projects').select('data').eq('user_id', account.id).order('updated_at', { ascending: false });
  return (data ?? []).map((r: { data: Project }) => r.data);
}
