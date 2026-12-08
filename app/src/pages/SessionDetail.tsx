import { ChevronLeft, Flame, Share2, Trash2, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { confirm } from '../components/feedback';
import { Medal } from '../components/Medal';
import { PremiumNudge } from '../components/PremiumNudge';
import { WorkoutShareSheet, type WorkoutCard } from '../components/WorkoutShare';
import { Section, Stat } from '../components/ui';
import { exerciseName, getExercise } from '../data/exercises';
import { t, tp } from '../i18n';
import { sessionName } from '../lib/names';
import { ACHIEVEMENTS, achievementDescription, achievementTitle, unlockedAchievements } from '../lib/achievements';
import { fmtClock, fmtDate, fmtNumber, fmtVolume, fmtWeight } from '../lib/format';
import { maybeAskReview } from '../lib/review';
import { kgToDisplay, newRecords, volume } from '../lib/progression';
import { durationMin } from '../lib/stats';
import { useStreak } from '../lib/streak';
import { actions, useStore } from '../store/store';

const kindLabel = (kind: 'e1rm' | 'peso' | 'reps') => t(`record.${kind}`);

export default function SessionDetail() {
    const { id } = useParams();
    const [params] = useSearchParams();
    const isNew = params.get('nuevo') === '1';
    const sessions = useStore(s => s.sessions);
    const unit = useStore(s => s.profile?.unit ?? 'kg');
    const days = useStore(s => s.profile?.daysPerWeek ?? 3);
    const navigate = useNavigate();
    const index = sessions.findIndex(s => s.id === id);
    const session = sessions[index];
    const [notes, setNotes] = useState(session?.notes ?? '');
    const [sharing, setSharing] = useState(false);
    const streak = useStreak().activeStreak;

    // Medals earned with this very session.
    const medals = useMemo(() => {
        if (!session) return [];
        const unlocked = unlockedAchievements(sessions, days);
        return ACHIEVEMENTS.filter(a => unlocked.get(a.id)?.sessionId === session.id);
    }, [sessions, session, days]);

    useEffect(() => {
        if (isNew && medals.length) actions.markAchievementsSeen(medals.map(m => m.id));
    }, [isNew, medals]);
    const records = useMemo(() => {
        if (!session) return [];
        const before = sessions.slice(index + 1).flatMap(s => s.sets);
        return newRecords(before, session.sets);
    }, [sessions, session, index]);

    // A good moment to ask for a rating: right after a finished workout
    // (sooner if it beat a record), once the summary has been seen.
    useEffect(() => {
        if (!isNew) return;
        const timer = window.setTimeout(() => void maybeAskReview(sessions.length, records.length > 0), 2500);
        return () => window.clearTimeout(timer);
    }, [isNew]);

    if (!session) {
        return (
            <div className="p-6 text-center text-white/60">
                {t('session.missing')} <Link to="/progreso" className="text-brand underline">{t('session.seeHistory')}</Link>
            </div>
        );
    }

    const byExercise = new Map<string, typeof session.sets>();
    for (const set of session.sets) byExercise.set(set.exerciseId, [...(byExercise.get(set.exerciseId) ?? []), set]);

    // The best set of the record's exercise, for the card.
    const top = records[0];
    const topSets = top ? byExercise.get(top.exerciseId) ?? [] : [];
    const topSet = topSets.reduce<(typeof topSets)[number] | undefined>((best, s) => (!best || s.weightKg > best.weightKg || (s.weightKg === best.weightKg && s.reps > best.reps) ? s : best), undefined);
    const topValue = topSet ? (topSet.weightKg > 0 ? `${fmtWeight(topSet.weightKg, unit)} × ${topSet.reps}` : `${topSet.reps} ${t('unit.reps')}`) : '';
    const stats = [
        { value: `${durationMin(session)} min`, label: t('stat.duration') },
        { value: fmtVolume(volume(session.sets), unit), label: t('stat.volume') },
        { value: String(session.sets.length), label: t('stat.sets') },
    ];
    const card: WorkoutCard = {
        title: sessionName(session),
        streak: isNew && streak > 0 ? { value: String(streak), label: tp('session.streak', streak) } : undefined,
        record: top ? { label: t('session.newRecord'), name: exerciseName(top.exerciseId), value: topValue } : undefined,
        stats,
    };

    const remove = async () => {
        if (!(await confirm({ title: t('session.delete.title'), message: t('session.delete.message'), confirmLabel: t('common.delete'), danger: true }))) return;
        actions.deleteSession(session.id);
        navigate('/progreso', { replace: true });
    };

    return (
        <div className="space-y-5 pb-4">
            <header className="flex items-center gap-2 px-2 pt-4">
                <button onClick={() => (isNew ? navigate('/') : navigate(-1))} aria-label={t('common.back')} className="rounded-lg p-2 text-white/60 hover:bg-ink-3 hover:text-white">
                    <ChevronLeft size={22} />
                </button>
                <div className="min-w-0 flex-1">
                    {!isNew && <h1 className="truncate text-2xl">{sessionName(session)}</h1>}
                    <p className="text-sm text-white/50">{fmtDate(session.startedAt)}</p>
                </div>
            </header>

            {/* Just saved: a celebration worth sharing, streak and record big. */}
            {isNew && (
                <Section>
                    <div className="relative overflow-hidden rounded-3xl border border-brand/30 bg-ink-2 p-5">
                        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/25 blur-3xl" />
                        <p className="label relative text-brand">{t('session.saved')}</p>
                        <h1 className="relative mt-1 text-4xl uppercase leading-none">{sessionName(session)}</h1>
                        {streak > 0 && (
                            <div className="relative mt-5 flex items-end gap-2">
                                <Flame size={46} className="mb-1 fill-brand text-brand" aria-hidden />
                                <span className="font-display text-7xl leading-[0.85] text-brand">{streak}</span>
                                <span className="pb-1 text-sm font-semibold uppercase tracking-wide text-white/70">{tp('session.streak', streak)}</span>
                            </div>
                        )}
                        {top && (
                            <div className="relative mt-4 flex items-center gap-3 rounded-2xl bg-brand/15 p-3">
                                <Trophy size={28} className="shrink-0 text-brand" aria-hidden />
                                <div className="min-w-0">
                                    <p className="label text-brand">{t('session.newRecord')}</p>
                                    <p className="truncate font-display text-2xl leading-tight">{exerciseName(top.exerciseId)}</p>
                                    <p className="text-sm text-white/70">{topValue}</p>
                                </div>
                            </div>
                        )}
                        <div className="relative mt-4 grid grid-cols-3 gap-2">
                            {stats.map(s => <Stat key={s.label} value={s.value} label={s.label} big />)}
                        </div>
                        <button onClick={() => setSharing(true)} className="btn-primary relative mt-4 w-full"><Share2 size={18} /> {t('session.shareCard')}</button>
                    </div>
                </Section>
            )}

            <Section>
                {!isNew && (
                    <div className="grid grid-cols-3 gap-2">
                        {stats.map(s => <Stat key={s.label} value={s.value} label={s.label} />)}
                    </div>
                )}
                {session.activeSec !== undefined && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                        <Stat value={fmtClock(session.activeSec)} label={t('workout.activeTime')} />
                        <Stat value={fmtClock(session.restSec ?? 0)} label={t('workout.restTime')} />
                    </div>
                )}
            </Section>

            {medals.length > 0 && (
                <Section title={medals.length === 1 ? t('session.newMedal') : t('session.newMedals')}>
                    <ul className="space-y-2">
                        {medals.map(m => (
                            <li key={m.id} className="card flex animate-rise items-center gap-3 p-3">
                                <Medal achievement={m} unlocked />
                                <div>
                                    <p className="font-semibold">{achievementTitle(m)}</p>
                                    <p className="text-sm text-white/55">{achievementDescription(m)}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </Section>
            )}

            {records.length > 0 && (
                <Section title={t('section.records')}>
                    <ul className="space-y-2">
                        {records.map(r => (
                            <li key={r.exerciseId} className="card flex items-center gap-3 border-brand/30 bg-brand/5 p-3">
                                <Trophy className="shrink-0 text-brand" size={20} />
                                <span className="text-sm"><b>{exerciseName(r.exerciseId)}</b>: {kindLabel(r.kind)}</span>
                            </li>
                        ))}
                    </ul>
                </Section>
            )}

            <Section title={t('section.exercises')}>
                <div className="space-y-2">
                    {[...byExercise].map(([exerciseId, sets]) => (
                        <div key={exerciseId} className="card p-4">
                            <Link to={`/ejercicios/${exerciseId}`} className="font-semibold hover:text-brand-strong">{exerciseName(exerciseId)}</Link>
                            <ol className="mt-2 flex flex-wrap gap-2 text-sm tabular-nums text-white/75">
                                {sets.map(s => (
                                    <li key={s.id} className="rounded-lg bg-ink-3 px-2.5 py-1">
                                        {s.weightKg > 0 ? `${fmtNumber(kgToDisplay(s.weightKg, unit))} × ${s.reps}` : `${s.reps}${getExercise(exerciseId)?.timed ? ' s' : ` ${t('unit.reps')}`}`}
                                    </li>
                                ))}
                            </ol>
                            {sets.some(s => s.weightKg > 0) && (
                                <p className="mt-2 text-xs text-white/45">{t('session.bestSet')}: {fmtWeight(Math.max(...sets.map(s => s.weightKg)), unit)}</p>
                            )}
                        </div>
                    ))}
                </div>
            </Section>

            {/* The workout comes first; Premium is a small card after it. */}
            {isNew && <Section><PremiumNudge workouts={sessions.length} /></Section>}

            <Section title={t('session.notes')}>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => actions.setSessionNotes(session.id, notes)}
                    rows={3} placeholder={t('session.notesPlaceholder')} aria-label={t('session.notesLabel')}
                    className="w-full resize-none rounded-2xl border border-line bg-ink-2 p-4 text-sm outline-none placeholder:text-white/35 focus:border-brand" />
            </Section>

            <Section>
                <div className="space-y-2">
                    {!isNew && <button onClick={() => setSharing(true)} className="btn-ghost w-full"><Share2 size={16} /> {t('common.share')}</button>}
                    {isNew ? (
                        <Link to="/" className="btn-primary w-full">{t('common.done')}</Link>
                    ) : (
                        <button onClick={remove} className="btn-danger w-full"><Trash2 size={16} /> {t('session.delete')}</button>
                    )}
                </div>
            </Section>
            <WorkoutShareSheet card={card} open={sharing} onClose={() => setSharing(false)} />
        </div>
    );
}
