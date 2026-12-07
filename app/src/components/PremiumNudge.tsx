import { Crown, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { premiumAvailable, usePremiumActive } from '../lib/premium';

// Premium is offered once the user has felt what the app does: after their
// second finished workout, on the workout summary, once. Not at sign-up.
const KEY = 'fitness-life:premium-nudge';
const shown = () => {
    try { return localStorage.getItem(KEY) === '1'; } catch { return true; }
};
const markShown = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* shown again next time */ }
};

export const PremiumNudge = ({ workouts }: { workouts: number }) => {
    const premium = usePremiumActive();
    const [visible] = useState(() => premiumAvailable() && !premium && workouts >= 2 && !shown());
    const [closed, setClosed] = useState(false);
    if (!visible || closed) return null;
    const close = () => { markShown(); setClosed(true); };
    // Small, after the workout summary: the user's own result stays the star.
    return (
        <div className="welcome-in relative flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#1a1206] to-black p-3.5 pr-9 text-snow ring-1 ring-amber-400/30">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300"><Crown size={20} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold leading-snug">{t('nudge.title', { n: workouts })}</span>
                <span className="block text-xs text-snow/60">{t('nudge.small')}</span>
            </span>
            <Link to="/premium" onClick={markShown} className="shrink-0 rounded-full bg-gradient-to-r from-amber-300 to-amber-500 px-3 py-1.5 text-xs font-bold text-neutral-900">{t('nudge.cta')}</Link>
            <button onClick={close} aria-label={t('premium.notNow')} className="absolute right-1.5 top-1.5 rounded-full p-1.5 text-snow/45 hover:text-snow"><X size={14} /></button>
        </div>
    );
};
