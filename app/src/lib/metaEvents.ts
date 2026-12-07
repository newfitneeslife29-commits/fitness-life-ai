import { Capacitor, registerPlugin } from '@capacitor/core';

// Tells Meta (the Facebook SDK built into the phone apps) that someone created
// an account, so the ads can count and optimize for registrations and not only
// installs. Nothing personal is sent: just the event and how they signed up.

interface MetaEventsPlugin {
    registered(options: { method: string }): Promise<void>;
}
const MetaEvents = registerPlugin<MetaEventsPlugin>('MetaEvents');

const LOGGED_KEY = 'fitness-life:registration-logged';
// An account created this recently counts as a new registration (a sign-in to
// an older account does not).
const NEW_ACCOUNT_MS = 30 * 60_000;

export const isNewAccount = (createdAt: string | undefined, now = Date.now()) => {
    const created = createdAt ? Date.parse(createdAt) : NaN;
    return Number.isFinite(created) && now - created >= -60_000 && now - created < NEW_ACCOUNT_MS;
};

export const logRegistration = (user: { id: string; created_at?: string; is_anonymous?: boolean; app_metadata?: { provider?: unknown } }) => {
    if (!Capacitor.isNativePlatform() || user.is_anonymous || !isNewAccount(user.created_at)) return;
    try {
        if (localStorage.getItem(LOGGED_KEY) === user.id) return;
        localStorage.setItem(LOGGED_KEY, user.id);
    } catch {
        return;
    }
    void MetaEvents.registered({ method: String(user.app_metadata?.provider ?? 'email') }).catch(() => {});
};
