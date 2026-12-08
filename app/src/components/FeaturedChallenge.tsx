import { ChevronRight, Medal, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { locale, t, tp } from '../i18n';
import { challengeGoal, challengeName, challengeStatus, featuredChallenge, fetchPeople, type ChallengeDef } from '../lib/challenges';
import { haptic } from '../lib/native';
import { actions, useStore } from '../store/store';
import { toast } from './feedback';

// The campaign challenge of the moment (the January 21-day one): joined with
// one tap, offered right after sign-up and on top of the home screen.

const SEEN = 'fitness-life:featured-invite:';
const seen = (id: string) => {
    try { return localStorage.getItem(SEEN + id) === '1'; } catch { return true; }
};
const markSeen = (id: string) => {
    try { localStorage.setItem(SEEN + id, '1'); } catch { /* asked again next time */ }
};

export const joinFeatured = (def: ChallengeDef) => {
    haptic('success');
    actions.joinChallenge(def.id);
    markSeen(def.id);
    toast(t('featured.joined', { name: challengeName(def.id) }), 4000);
};

const usePeople = (id: string | undefined) => {
    const account = useStore(s => s.account?.id ?? null);
    const [people, setPeople] = useState(0);
    useEffect(() => {
        if (!id || !account) return;
        void fetchPeople().then(p => setPeople(p[id] ?? 0)).catch(() => {});
    }, [id, account]);
    return people;
};

// Whether to open the invitation now: a featured challenge can be joined, the
// person isn't in it, and hasn't been asked yet.
export const shouldInviteFeatured = (joined: { id: string }[] | undefined) => {
    const def = featuredChallenge();
    return !!def && !joined?.some(j => j.id === def.id) && !seen(def.id);
};

// Full screen, once: "Join the challenge" with one big button.
export const FeaturedInvite = ({ onClose }: { onClose: () => void }) => {
    const def = featuredChallenge();
    const people = usePeople(def?.id);
    if (!def) return null;
    const close = () => { markSeen(def.id); onClose(); };
    const join = () => { joinFeatured(def); onClose(); };
    return (
        <div role="dialog" aria-modal aria-labelledby="featured-title" className="fixed inset-0 z-50 flex flex-col bg-ink px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute -left-20 -top-24 h-80 w-80 rounded-full bg-brand/40 blur-3xl" />
                <div className="absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-orange-600/30 blur-3xl" />
            </div>
            <div className="relative flex flex-1 flex-col items-center justify-center text-center">
                <span className="mb-6 flex h-28 w-28 items-center justify-center rounded-[2rem] bg-gradient-to-br from-brand to-orange-600 text-6xl shadow-xl shadow-brand/40" aria-hidden>{def.emoji}</span>
                <p className="text-sm font-bold uppercase tracking-widest text-brand">{t('featured.eyebrow')}</p>
                <h1 id="featured-title" className="mt-2 text-4xl font-black tracking-tight">{challengeName(def.id)}</h1>
                <p className="mt-3 max-w-xs text-lg text-white/75">{challengeGoal(def.id)}</p>
                <ul className="mt-6 space-y-2 text-left text-sm text-white/70">
                    <li className="flex items-center gap-2"><Trophy size={16} className="text-amber-300" /> {t('featured.point1')}</li>
                    <li className="flex items-center gap-2"><Medal size={16} className="text-amber-300" /> {t('featured.point2')}</li>
                    {people > 0 && <li className="flex items-center gap-2"><Users size={16} className="text-amber-300" /> {tp('challenges.people', people)}</li>}
                </ul>
            </div>
            <div className="relative space-y-2">
                <button onClick={join} className="btn-primary w-full py-4 text-lg">{t('featured.join')}</button>
                <button onClick={close} className="btn-ghost w-full">{t('auth.later')}</button>
            </div>
        </div>
    );
};

// On the home screen: "Join" with one tap, then the progress.
export const FeaturedCard = ({ placement }: { placement: 'top' | 'progress' }) => {
    const def = featuredChallenge();
    const mine = useStore(s => (def ? s.challenges?.find(c => c.id === def.id) : undefined));
    const sessions = useStore(s => s.sessions);
    const cardio = useStore(s => s.cardio);
    const steps = useStore(s => s.steps);
    const activeDays = useStore(s => s.activeDays);
    const people = usePeople(placement === 'top' && !mine ? def?.id : undefined);
    if (!def || (placement === 'top') !== !mine) return null;

    if (!mine) {
        return (
            <section aria-label={challengeName(def.id)} className="welcome-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-orange-500 to-orange-600 p-4 text-snow shadow-lg shadow-brand/30">
                <div className="flex items-center gap-3">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-snow/20 text-3xl" aria-hidden>{def.emoji}</span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold uppercase tracking-wider text-snow/80">{t('featured.eyebrow')}</span>
                        <span className="block text-xl font-black leading-tight">{challengeName(def.id)}</span>
                        <span className="block text-sm text-snow/85">{challengeGoal(def.id)}</span>
                    </span>
                </div>
                {people > 0 && <p className="mt-2 flex items-center gap-1 text-xs text-snow/80"><Users size={12} /> {tp('challenges.people', people)}</p>}
                <button onClick={() => joinFeatured(def)} className="mt-3 w-full rounded-2xl bg-snow py-3 text-base font-black text-neutral-900 active:scale-[0.98]">{t('featured.join')}</button>
            </section>
        );
    }

    const status = challengeStatus(mine, { sessions, cardio, steps, activeDays });
    if (status.state === 'ended') return null;
    const pct = Math.round((status.progress / status.target) * 100);
    return (
        <Link to="/retos" aria-label={challengeName(def.id)} className="card block p-4 active:scale-[0.99]">
            <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-orange-600 text-2xl" aria-hidden>{def.emoji}</span>
                <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{challengeName(def.id)}</span>
                    <span className="block text-sm text-white/60">
                        {status.state === 'soon' ? t('challenges.startsOn', { date: status.start.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })
                            : status.state === 'done' ? t('challenges.done')
                                : `${t('challenges.progress', { n: status.progress, target: status.target })} · ${tp('challenges.daysLeft', status.daysLeft)}`}
                    </span>
                </span>
                <ChevronRight size={18} className="text-white/40" />
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-4">
                <div className={`h-full rounded-full ${status.state === 'done' ? 'bg-amber-300' : 'bg-gradient-to-r from-brand to-amber-500'}`} style={{ width: `${pct}%` }} />
            </div>
        </Link>
    );
};
