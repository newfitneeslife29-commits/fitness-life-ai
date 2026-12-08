import { ChevronRight, Medal, Share2, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { locale, t, tp } from '../i18n';
import { CHALLENGES, challengeGoal, challengeName, challengeStatus, featuredChallenge, fetchPeople, type ChallengeDef } from '../lib/challenges';
import { openChallengeShare } from './ChallengeShare';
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
    // The card to tell everyone (Instagram stories, WhatsApp...).
    openChallengeShare(def.id);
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

// On top of the home screen while the campaign lasts: "Join" with one tap;
// once in, the challenge is the main card (day of the challenge, progress,
// share) until it ends, even past the last day it could be joined.
export const FeaturedCard = () => {
    const open = featuredChallenge();
    const challenges = useStore(s => s.challenges);
    const sessions = useStore(s => s.sessions);
    const cardio = useStore(s => s.cardio);
    const steps = useStore(s => s.steps);
    const activeDays = useStore(s => s.activeDays);
    const data = { sessions, cardio, steps, activeDays };
    // A featured challenge I'm in and still doing, else the one open to join.
    const running = CHALLENGES.filter(c => c.featured).map(c => ({ def: c, mine: challenges?.find(j => j.id === c.id) }))
        .find(x => x.mine && challengeStatus(x.mine, data).state !== 'ended');
    const def = running?.def ?? open;
    const mine = running?.mine ?? (def ? challenges?.find(c => c.id === def.id) : undefined);
    const people = usePeople(def && !mine ? def.id : undefined);
    if (!def) return null;

    if (!mine) {
        return (
            <section aria-label={challengeName(def.id)} className="welcome-in relative mx-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-orange-500 to-orange-600 p-4 text-snow shadow-lg shadow-brand/30">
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

    const status = challengeStatus(mine, data);
    if (status.state === 'ended') return null;
    const length = def.length ?? 30;
    const day = Math.min(length, Math.max(1, length - status.daysLeft + 1));
    const pct = Math.round((status.progress / status.target) * 100);
    const startDate = status.start.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
    const headline = status.state === 'soon' ? t('challenges.startsOn', { date: startDate })
        : status.state === 'done' ? t('challenges.done')
            : t('featured.day', { n: day, total: length });
    return (
        <section aria-label={challengeName(def.id)} className="welcome-in relative mx-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand via-orange-500 to-orange-600 p-4 text-snow shadow-lg shadow-brand/30">
            <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-snow/15 blur-2xl" />
            <Link to="/retos" className="relative flex items-center gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-snow/20 text-3xl" aria-hidden>{def.emoji}</span>
                <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold uppercase tracking-wider text-snow/80">{challengeName(def.id)}</span>
                    <span className="block font-display text-3xl leading-none">{headline}</span>
                    <span className="mt-0.5 block text-sm text-snow/85">
                        {status.state === 'soon' ? challengeGoal(def.id)
                            : `${t('featured.activeDays', { n: status.progress, target: status.target })}${status.state === 'running' ? ` · ${tp('challenges.daysLeft', status.daysLeft)}` : ''}`}
                    </span>
                </span>
                <ChevronRight size={20} className="shrink-0 text-snow/70" />
            </Link>
            <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-black/25">
                <div className={`h-full rounded-full ${status.state === 'done' ? 'bg-amber-300' : 'bg-snow'}`} style={{ width: `${Math.max(pct, status.state === 'soon' ? 0 : 3)}%` }} />
            </div>
            <button onClick={() => openChallengeShare(def.id)} className="relative mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-black/20 py-2.5 text-sm font-bold active:scale-[0.98]">
                <Share2 size={16} /> {t('challengeShare.button')}
            </button>
        </section>
    );
};
