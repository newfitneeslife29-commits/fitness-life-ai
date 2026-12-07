import { logRegistration } from './metaEvents';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AuthError, User } from '@supabase/supabase-js';
import { confirm } from '../components/feedback';
import { t } from '../i18n';
import { actions, getState } from '../store/store';
import { browserStyle } from './native';
import { forgetPushToken } from './push';
import type { Account } from '../store/types';
import { flushCloud, forgetCloudState, startCloudSync, syncAccount } from './cloud';
import { startCommunityProfileSync } from './community';
import { switchPremiumUser } from './premium';
import { AUTH_STORAGE_KEY, backendAvailable, getSupabase, SITE_URL } from './supabase';

// Accounts with Supabase Auth: e-mail and password, Google and Apple.
// Without an account the app keeps working with an anonymous session.
//
// OAuth on the web redirects back to the page (?code=...). Inside the
// iOS/Android apps it opens the system browser and comes back through the
// com.fitnesslife.app://auth-callback link (declared in AndroidManifest.xml
// and Info.plist). Apple on iPhone/iPad uses the system's own Sign in with
// Apple sheet (AppleSignInPlugin.swift) and gives its token to Supabase.

export const authAvailable = backendAvailable;

export type OAuthProvider = 'google' | 'apple' | 'facebook';
const NATIVE_CALLBACK = 'com.fitnesslife.app://auth-callback';
const native = Capacitor.isNativePlatform();

// Where web OAuth and e-mail links come back to. In the apps, e-mail links
// (confirm, reset password) open the app: the sign-in code can only be
// exchanged where it was requested (PKCE), so the website can't finish it.
const webRedirect = () => (native ? SITE_URL : `${location.origin}${location.pathname}`);
const emailRedirect = () => (native ? NATIVE_CALLBACK : webRedirect());

export type AuthErrorCode = 'invalid' | 'exists' | 'weak' | 'email' | 'confirm' | 'network' | 'rate' | 'failed';
export class AuthFailure extends Error {
    constructor(public code: AuthErrorCode) {
        super(code);
    }
}

const failure = (e: AuthError | Error): AuthFailure => {
    const { code, status } = e as AuthError;
    const msg = e.message.toLowerCase();
    if (code === 'invalid_credentials' || msg.includes('invalid login')) return new AuthFailure('invalid');
    if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) return new AuthFailure('exists');
    if (code === 'weak_password' || msg.includes('password should')) return new AuthFailure('weak');
    if (code === 'email_address_invalid' || code === 'validation_failed' || msg.includes('invalid email')) return new AuthFailure('email');
    if (code === 'email_not_confirmed') return new AuthFailure('confirm');
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || status === 429) return new AuthFailure('rate');
    if (e.name === 'AuthRetryableFetchError' || status === 0 || msg.includes('fetch')) return new AuthFailure('network');
    return new AuthFailure('failed');
};

const metaName = (user: User) => {
    const m = user.user_metadata ?? {};
    const name = m.full_name ?? m.name ?? [m.given_name, m.family_name].filter(Boolean).join(' ');
    return typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : null;
};
const toAccount = (user: User | null | undefined): Account | null =>
    !user || user.is_anonymous ? null : { id: user.id, email: user.email ?? null, provider: String(user.app_metadata?.provider ?? 'email'), name: metaName(user) ?? (user.app_metadata?.provider === 'apple' ? appleName() : null) };

// Apple shares the name once, before the account exists in the app: kept here
// so the first screens can use it right away.
const APPLE_NAME_KEY = 'fitness-life:apple-name';
export const appleName = (): string | null => {
    try {
        return localStorage.getItem(APPLE_NAME_KEY);
    } catch {
        return null;
    }
};

// Fired when an e-mail "reset password" link is opened: the app asks for a new one.
export const PASSWORD_RECOVERY_EVENT = 'fitness-life:password-recovery';
// Fired when a sign-in link coming back to the app can't be used (expired, cancelled).
export const AUTH_LINK_FAILED_EVENT = 'fitness-life:auth-link-failed';

const onAccount = (account: Account | null) => {
    const before = getState().account;
    if (account?.id === before?.id) return;
    // Premium bought without an account belongs to the anonymous id: carry it over.
    const carryPremium = !before && Boolean(account) && Boolean(getState().premium?.active);
    actions.setAccount(account);
    actions.setAiUsage(null);
    actions.setPremium(null);
    void switchPremiumUser(carryPremium);
    if (account) void syncAccount(account, true);
    else forgetCloudState();
};

let listening: Promise<void> | null = null;

// Starts watching the session. Called at launch when there may be one
// (stored session or an OAuth callback) and before any sign-in.
export const startAuth = () => {
    listening ??= (async () => {
        const supabase = await getSupabase();
        startCloudSync();
        startCommunityProfileSync();
        supabase.auth.onAuthStateChange((event, session) => {
            // Supabase asks not to await other auth calls inside this callback.
            window.setTimeout(() => {
                if (event === 'PASSWORD_RECOVERY') {
                    // A reset link signs the person in, but only sends this event.
                    onAccount(toAccount(session?.user));
                    window.dispatchEvent(new Event(PASSWORD_RECOVERY_EVENT));
                } else if (event === 'INITIAL_SESSION') {
                    const account = toAccount(session?.user);
                    if (account && account.id === getState().account?.id) void syncAccount(account, false);
                    else onAccount(account);
                } else if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
                    if (event === 'SIGNED_IN' && session?.user) logRegistration(session.user);
                    onAccount(toAccount(session?.user));
                }
            }, 0);
        });
        if (/[?&]code=/.test(location.search)) {
            // Web OAuth: Supabase exchanges the code on load; then clean the address.
            await supabase.auth.getSession();
            history.replaceState(null, '', `${location.pathname}${location.hash}`);
        }
        if (native) {
            const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')]);
            await App.addListener('appUrlOpen', async ({ url }) => {
                if (!url.startsWith(NATIVE_CALLBACK)) return;
                // Android closes the browser tab itself when the app comes back
                // (closing it again can leave an empty screen on top).
                if (Capacitor.getPlatform() === 'ios') await Browser.close().catch(() => {});
                const link = new URL(url);
                const params = new URLSearchParams(link.hash.slice(1));
                link.searchParams.forEach((v, k) => params.set(k, v));
                const code = params.get('code');
                const failed = params.get('error_description') || params.get('error')
                    || (code ? (await supabase.auth.exchangeCodeForSession(code)).error?.message : null);
                if (failed) window.dispatchEvent(new CustomEvent(AUTH_LINK_FAILED_EVENT, { detail: failed }));
            });
        }
    })().catch(e => {
        listening = null;
        throw e;
    });
    return listening;
};

// At launch, only load Supabase when there may be a session to restore.
export const initAuth = () => {
    if (!authAvailable()) return;
    const stored = (() => {
        try {
            return localStorage.getItem(AUTH_STORAGE_KEY) !== null;
        } catch {
            return false;
        }
    })();
    // In the apps a sign-in link can open the app before any session exists, so always listen there.
    if (native || stored || getState().account || /[?&]code=/.test(location.search)) void startAuth().catch(() => {});
};

const ready = async () => {
    try {
        await startAuth();
        return await getSupabase();
    } catch (e) {
        throw failure(e as Error);
    }
};

// 'signedIn', or 'confirm' when the project asks to confirm the e-mail first.
export const signUpWithEmail = async (email: string, password: string): Promise<'signedIn' | 'confirm'> => {
    const supabase = await ready();
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: emailRedirect() } });
    if (error) throw failure(error);
    // An e-mail already in use comes back without identities (and without an error).
    if (data.user && data.user.identities?.length === 0) throw new AuthFailure('exists');
    return data.session ? 'signedIn' : 'confirm';
};

export const signInWithEmail = async (email: string, password: string) => {
    const supabase = await ready();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw failure(error);
};

interface AppleSignInPlugin {
    signIn(options: { nonce: string }): Promise<{ identityToken: string; givenName?: string; familyName?: string }>;
}
const AppleSignIn = registerPlugin<AppleSignInPlugin>('AppleSignIn');

const randomNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');

// Closing Apple's sheet isn't an error: nothing happens.
const signInWithAppleNative = async (supabase: Awaited<ReturnType<typeof ready>>) => {
    const nonce = randomNonce();
    let apple;
    try {
        apple = await AppleSignIn.signIn({ nonce });
    } catch (e) {
        if ((e as { code?: string }).code === 'canceled') return;
        throw failure(e as Error);
    }
    // Apple shares the name only on the first sign-in: keep it (here and on the account).
    const name = [apple.givenName, apple.familyName].filter(Boolean).join(' ').trim();
    if (name) {
        try { localStorage.setItem(APPLE_NAME_KEY, name); } catch { /* the account keeps it */ }
    }
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: apple.identityToken, nonce });
    if (error) throw failure(error);
    if (name) void supabase.auth.updateUser({ data: { full_name: name } }).catch(() => {});
};

export const signInWithProvider = async (provider: OAuthProvider) => {
    const supabase = await ready();
    if (provider === 'apple' && Capacitor.getPlatform() === 'ios') return signInWithAppleNative(supabase);
    if (!native) {
        const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: webRedirect() } });
        if (error) throw failure(error);
        return; // the page leaves for the provider
    }
    const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: NATIVE_CALLBACK, skipBrowserRedirect: true } });
    if (error || !data.url) throw failure(error ?? new Error('no url'));
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: data.url, presentationStyle: browserStyle() });
};

export const sendPasswordReset = async (email: string) => {
    const supabase = await ready();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: emailRedirect() });
    if (error) throw failure(error);
};

export const updatePassword = async (password: string) => {
    const supabase = await ready();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw failure(error);
};

// The data stays in the account; this phone goes back to a clean start, so
// the next account (or someone else) doesn't get it.
// Returns false when the person keeps the session (changes not sent yet).
export const signOut = async (): Promise<boolean> => {
    const supabase = await ready();
    const account = getState().account;
    if (account) {
        const sent = await flushCloud(account.id).then(() => true, () => false);
        // Without signal the latest changes can't reach the account yet, and
        // signing out wipes this phone: only go ahead if the person says so.
        if (!sent && !(await confirm({ title: t('account.unsyncedTitle'), message: t('account.unsyncedMessage'), confirmLabel: t('account.signOutAnyway'), danger: true }))) return false;
        await forgetPushToken();
    }
    await supabase.auth.signOut({ scope: 'local' });
    onAccount(null);
    actions.resetAll();
    return true;
};

// Deletes the account, its cloud copy and its AI usage records (server side).
export const deleteAccount = async () => {
    const supabase = await ready();
    const { error } = await supabase.functions.invoke('account', { body: { action: 'delete' } });
    if (error) throw new AuthFailure('failed');
    await supabase.auth.signOut({ scope: 'local' });
    onAccount(null);
};

export interface Providers {
    google: boolean;
    apple: boolean;
    facebook: boolean;
}

let providers: Promise<Providers> | null = null;

// Which sign-in buttons to show: what the Supabase project has turned on.
// The last answer is kept, so a slow or failed check (weak signal on the
// first open) still shows the Google and Apple buttons seen before.
const PROVIDERS_KEY = 'fitness-life:auth-providers';
export const knownProviders = (): Providers | null => {
    try {
        const v = JSON.parse(localStorage.getItem(PROVIDERS_KEY) ?? 'null');
        return v && typeof v === 'object' ? { google: Boolean(v.google), apple: Boolean(v.apple), facebook: Boolean(v.facebook) } : null;
    } catch {
        return null;
    }
};
const fetchProviders = () => fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' } })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((s: { external?: Record<string, boolean> }) => ({ google: Boolean(s.external?.google), apple: Boolean(s.external?.apple), facebook: Boolean(s.external?.facebook) }));
export const enabledProviders = () => {
    providers ??= fetchProviders()
        // One more try after a moment: the first request on a fresh install often fails.
        .catch(() => new Promise<Providers>((resolve, reject) => window.setTimeout(() => fetchProviders().then(resolve, reject), 1500)))
        .then(p => {
            try {
                localStorage.setItem(PROVIDERS_KEY, JSON.stringify(p));
            } catch { /* private mode */ }
            return p;
        })
        .catch(() => {
            providers = null; // try again next time
            return knownProviders() ?? { google: false, apple: false, facebook: false };
        });
    return providers;
};
