import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth, cloudEnabled } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Field, Notice, Segmented } from '../components/ui';

export function Login() {
  const { signIn, signUp, localSignIn } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (!cloudEnabled) localSignIn(name || email.split('@')[0]);
      else if (mode === 'in') await signIn(email, password);
      else await signUp(email, password, name);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setMsg(m === 'confirm-email'
        ? { tone: 'ok', text: t('Te enviamos un correo para confirmar tu cuenta. Ábrelo y vuelve a iniciar sesión.', 'We sent you an email to confirm your account. Open it and sign in again.') }
        : { tone: 'error', text: m });
    } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <img src="./icon.svg" alt="" className="mx-auto mb-4 size-16" />
          <h1 className="text-3xl font-bold">AI Clip <span className="text-brand">Studio</span></h1>
          <p className="mt-2 text-sm text-muted">{t('Crea videos cortos profesionales con IA. Gratis, sin créditos ni suscripciones.', 'Create professional short videos with AI. Free, no credits or subscriptions.')}</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          {cloudEnabled && <Segmented value={mode} onChange={setMode} options={[{ value: 'in', label: t('Iniciar sesión', 'Sign in') }, { value: 'up', label: t('Crear cuenta', 'Sign up') }]} />}
          {(!cloudEnabled || mode === 'up') && (
            <Field label={t('Tu nombre', 'Your name')}><input className="input" value={name} onChange={(e) => setName(e.target.value)} required={!cloudEnabled} autoComplete="name" /></Field>
          )}
          {cloudEnabled && (
            <>
              <Field label={t('Correo', 'Email')}><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></Field>
              <Field label={t('Contraseña', 'Password')}><input className="input" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></Field>
            </>
          )}
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <button className="btn-primary w-full" disabled={busy}><Sparkles className="size-4" />{!cloudEnabled ? t('Empezar a crear', 'Start creating') : mode === 'in' ? t('Entrar', 'Sign in') : t('Crear cuenta gratis', 'Create free account')}</button>
          {!cloudEnabled && <p className="text-center text-xs text-muted">{t('Tu cuenta y tus proyectos se guardan en este dispositivo.', 'Your account and projects are stored on this device.')}</p>}
          {cloudEnabled && <button type="button" className="w-full text-center text-xs text-muted underline-offset-2 hover:underline" onClick={() => localSignIn(name || 'Creador')}>{t('Usar sin cuenta (solo en este dispositivo)', 'Use without an account (this device only)')}</button>}
        </form>
        <button className="mx-auto mt-4 block text-xs text-muted hover:text-white" onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</button>
      </div>
    </div>
  );
}
