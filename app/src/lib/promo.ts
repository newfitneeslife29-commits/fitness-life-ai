import { useSyncExternalStore } from 'react';
import { locale } from '../i18n';
import { backendAvailable, getSupabase } from './supabase';

// Premium free for everyone, with or without an account, until a date. The
// date lives on the server (public.app_config, key premium_free_until) so it
// can be moved or ended without a new app version; the AI server reads the
// same row. Until the app hears from the server it uses the date it shipped
// with, and then the last one it heard (kept on the phone for offline use).
// null or a past date: no promotion, back to the normal subscription.

// January 15, 2027, 11:59 p.m. New York time (EST, UTC-5).
export const DEFAULT_PROMO_END = '2027-01-16T04:59:59Z';
const STORAGE_KEY = 'fitness-life:premium-free-until';
const NONE = 'none';

const read = (): string | null => {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === NONE) return null;
        if (saved && !Number.isNaN(Date.parse(saved))) return saved;
    } catch { /* storage blocked */ }
    return DEFAULT_PROMO_END;
};

let end: string | null = read();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

export const setPromoEnd = (value: string | null) => {
    const next = value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
    try { localStorage.setItem(STORAGE_KEY, next ?? NONE); } catch { /* storage blocked */ }
    if (next === end) return;
    end = next;
    notify();
};

export const promoEnd = () => end;
export const promoActiveAt = (now: number, until = end) => until !== null && now <= Date.parse(until);
export const promoActive = () => promoActiveAt(Date.now());

// Re-checked at the end date (and every few hours, timers can't wait weeks),
// so the app goes back to normal on its own while it stays open.
let timer: number | undefined;
const schedule = () => {
    window.clearTimeout(timer);
    if (!end) return;
    const left = Date.parse(end) - Date.now();
    if (left < 0) return;
    timer = window.setTimeout(() => { notify(); schedule(); }, Math.min(left + 1000, 6 * 3600_000));
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) schedule();
    return () => {
        listeners.delete(listener);
        if (!listeners.size) window.clearTimeout(timer);
    };
};

// True while the promotion is on (re-renders when it starts or ends).
export const usePromoActive = () => useSyncExternalStore(subscribe, promoActive, () => false);
export const usePromoEnd = () => useSyncExternalStore(subscribe, promoEnd, () => null);

// "January 15" in the app's language, on New York's calendar.
export const promoEndLabel = (until = end) =>
    until ? new Date(until).toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'America/New_York' }) : '';

// Reads the date from the server (on start and when the app comes back).
export const refreshPromo = async () => {
    if (!backendAvailable()) return;
    try {
        const supabase = await getSupabase();
        const { data, error } = await supabase.from('app_config').select('value').eq('key', 'premium_free_until').maybeSingle();
        if (error) return; // older server or offline: keep what we have
        const value = (data?.value ?? null) as unknown;
        setPromoEnd(typeof value === 'string' ? value : null);
        schedule();
    } catch { /* offline */ }
};
