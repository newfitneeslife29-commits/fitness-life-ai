import { ArrowDownRight, ArrowUpRight, Bike, ChevronRight, Columns2, Footprints, LineChart as ChartIcon, Minus, Moon, Play, Scale, Share2, Sparkles, Trash2, Trophy } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, TrainingCalendar, VolumeBars, WeekBars } from '../components/Charts';
import { RecoveryCard, WeightGoalCard } from '../components/BodyCards';
import { Medal } from '../components/Medal';
import { SourcesLink } from '../components/SourcesLink';
import { ACHIEVEMENTS, achievementTitle } from '../lib/achievements';
import { useUnlocked } from '../lib/useAchievements';
import { toast } from '../components/feedback';
import { HeroStat, PageHeader, Section } from '../components/ui';
import { exerciseName, getExercise, muscleLabel, type Muscle } from '../data/exercises';
import { locale, t, tp } from '../i18n';
import { sessionName } from '../lib/names';
import { fmtDate, fmtNumber, fmtShortDate, fmtVolume, parseDecimal } from '../lib/format';
import { displayToKg, kgToDisplay, personalRecords, volume } from '../lib/progression';
import { durationMin, exerciseSeries, monthCompare, sessionsThisWeek, setsPerMuscle, strengthGains, streakWeeks, trainingCalendar, weekStart, weeklySeries } from '../lib/stats';
import { localDay } from '../lib/activity';
import { distUnit, toDist } from '../lib/cardio';
import { cardioTotals, stepsOn } from '../lib/movement';
import { actions, useStore } from '../store/store';
import type { Unit } from '../store/types';

const BodyWeightCard = ({ unit }: { unit: Unit }) => {
    const entries = useStore(s => s.bodyWeights);
    const [value, setValue] = useState('');
    const latest = entries[0];
    const monthAgo = entries.find(e => Date.parse(e.date) <= Date.now() - 28 * 86_400_000);
    const change = latest && monthAgo ? kgToDisplay(latest.weightKg, unit) - kgToDisplay(monthAgo.weightKg, unit) : null;
    const points = entries.slice(0, 60).map(e => ({ date: e.date, value: kgToDisplay(e.weightKg, unit) })).reverse();

    const save = () => {
        const n = parseDecimal(value);
        if (!Number.isFinite(n) || n < 20 || n > 400) {
            toast(t('bw.invalid'));
            return;
        }
        actions.logBodyWeight(displayToKg(n, unit));
        setValue('');
        toast(t('bw.saved'));
    };

    return (
        <div className="card space-y-3 p-4">
            <div className="flex items-end justify-between gap-3">
                <div>
                    <p className="text-2xl font-bold tabular-nums">{latest ? `${fmtNumber(kgToDisplay(latest.weightKg, unit))} ${unit}` : '—'}</p>
                    <p className="text-xs text-white/50">
                        {latest ? t('bw.last', { date: fmtShortDate(latest.date) }) : t('bw.none')}
                        {change !== null && ` · ${t('bw.change', { change: `${change > 0 ? '+' : ''}${fmtNumber(change)} ${unit}` })}`}
                    </p>
                </div>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-snow shadow-md shadow-orange-500/30"><Scale size={22} /></span>
            </div>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); save(); }}>
                <input value={value} onChange={e => setValue(e.target.value)} inputMode="decimal" placeholder={t('bw.placeholder', { unit })} aria-label={t('bw.label')}
                    className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                <button className="btn-primary px-4 py-2" disabled={!value.trim()}>{t('common.save')}</button>
            </form>
            {points.length >= 2 && <LineChart points={points} unit={unit} emptyText="" />}
            {entries.length > 0 && (
                <ul className="divide-y divide-line text-sm">
                    {entries.slice(0, 4).map(e => (
                        <li key={e.id} className="flex items-center justify-between py-2">
                            <span className="text-white/60">{fmtDate(e.date)}</span>
                            <span className="flex items-center gap-2 tabular-nums">
                                {fmtNumber(kgToDisplay(e.weightKg, unit))} {unit}
                                <button onClick={() => actions.deleteBodyWeight(e.id)} aria-label={t('bw.delete', { date: fmtDate(e.date) })} className="rounded p-1 text-white/35 hover:text-red-400"><Trash2 size={14} /></button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

// Steps, kilometres and sleep of the last 7 days, opening Movement.
const MovementWeek = ({ unit }: { unit: Unit }) => {
    const state = useStore(s => s);
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return localDay(d); });
    const steps = days.reduce((n, d) => n + stepsOn(state, d), 0);
    const km = cardioTotals(state.cardio ?? [], weekStart(new Date())).distanceM;
    const nights = (state.sleep ?? []).filter(e => days.includes(e.day));
    const sleep = nights.length ? nights.reduce((n, e) => n + e.minutes, 0) / nights.length / 60 : 0;
    const tile = (icon: ReactNode, value: string, label: string, color: string) => (
        <div className="card p-3">
            <span className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br text-snow ${color}`}>{icon}</span>
            <p className="text-lg font-bold tabular-nums leading-tight">{value}</p>
            <p className="text-[11px] text-white/50">{label}</p>
        </div>
    );
    return (
        <Link to="/movimiento" className="grid grid-cols-3 gap-2">
            {tile(<Footprints size={16} />, fmtNumber(Math.round(steps / 7)), t('progress.stepsAvg'), 'from-orange-500 to-orange-600')}
            {tile(<Bike size={16} />, `${fmtNumber(Math.round(toDist(km, unit) * 10) / 10)} ${distUnit(unit)}`, t('progress.cardioWeek'), 'from-orange-500 to-orange-600')}
            {tile(<Moon size={16} />, sleep ? `${fmtNumber(Math.round(sleep * 10) / 10)} h` : '—', t('progress.sleepAvg'), 'from-orange-500 to-orange-600')}
        </Link>
    );
};

const compact = (n: number) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

// This month so far against the same days of last month.
const MonthCompare = ({ unit }: { unit: Unit }) => {
    const sessions = useStore(s => s.sessions);
    const { current, previous } = useMemo(() => monthCompare(sessions), [sessions]);
    // Compared only when both months have workouts: a first month (nothing
    // before) or a month just begun would only show red, discouraging numbers.
    const ready = previous.workouts > 0 && current.workouts > 0;
    const item = (label: string, now: number, before: number, fmt: (n: number) => string) => {
        if (!ready) {
            return (
                <div className="min-w-0 rounded-2xl bg-ink-3/60 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-white/45">{label}</p>
                    <p className="mt-1 truncate font-display text-2xl tabular-nums">{fmt(now)}</p>
                    <p className="truncate text-[11px] text-white/45">{t('progress.thisMonth')}</p>
                </div>
            );
        }
        const diff = before > 0 ? (now - before) / before : now > 0 ? 1 : 0;
        const pct = Math.round(diff * 100);
        const tone = pct > 0 ? 'text-good bg-good/15' : pct < 0 ? 'text-orange-400 bg-orange-500/15' : 'text-white/50 bg-white/10';
        const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
        const badge = before === 0 && now > 0 ? t('progress.new') : pct === 0 ? '0%' : `${pct > 0 ? '+' : '−'}${Math.min(999, Math.abs(pct))}%`;
        return (
            <div className="min-w-0 rounded-2xl bg-ink-3/60 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-white/45">{label}</p>
                <p className="mt-1 truncate font-display text-2xl tabular-nums">{fmt(now)}</p>
                <p className="truncate text-[11px] text-white/45">{t('progress.before', { value: fmt(before) })}</p>
                <span className={`mt-2 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${tone}`}>
                    <Icon size={13} strokeWidth={2.5} />{badge}
                </span>
            </div>
        );
    };
    return (
        <div className="card p-3">
            <div className="grid grid-cols-3 gap-2">
                {item(t('progress.workouts'), current.workouts, previous.workouts, n => fmtNumber(n))}
                {item(t('progress.minutes'), current.minutes, previous.minutes, n => fmtNumber(n))}
                {item(`${t('progress.volume')} (${unit})`, current.volumeKg, previous.volumeKg, n => compact(kgToDisplay(n, unit)))}
            </div>
            {ready
                ? <p className="px-1 pt-2 text-[11px] text-white/40">{t('progress.monthHint')}</p>
                : <p className="flex items-center gap-1.5 px-1 pt-2 text-xs font-medium text-good"><Sparkles size={14} className="shrink-0" /> {t(previous.workouts === 0 ? 'progress.firstMonth' : 'progress.newMonth')}</p>}
        </div>
    );
};

// Strength now against the first sessions, for the most trained lifts.
const StrengthGains = ({ unit }: { unit: Unit }) => {
    const sessions = useStore(s => s.sessions);
    const gains = useMemo(() => strengthGains(sessions), [sessions]);
    if (!gains.length) return <p className="card p-4 text-sm text-white/55">{t('progress.strengthEmpty')}</p>;
    const max = Math.max(...gains.map(g => g.nowKg));
    return (
        <div className="card space-y-4 p-4">
            {gains.map(g => (
                <Link key={g.exerciseId} to={`/ejercicios/${g.exerciseId}`} className="block">
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{exerciseName(g.exerciseId)}</span>
                        <span className={`shrink-0 text-xs font-bold tabular-nums ${g.change > 0 ? 'text-good' : g.change < 0 ? 'text-orange-400' : 'text-white/50'}`}>
                            {g.change > 0 ? '+' : ''}{Math.round(g.change * 100)}%
                        </span>
                    </div>
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-[10px] uppercase text-white/40">{t('progress.start')}</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink-4"><div className="h-full rounded-full bg-white/30" style={{ width: `${(g.beforeKg / max) * 100}%` }} /></div>
                            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-white/50">{fmtNumber(kgToDisplay(g.beforeKg, unit))} {unit}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-[10px] uppercase text-white/40">{t('progress.now')}</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink-4"><div className="h-full rounded-full bg-gradient-to-r from-brand to-amber-400" style={{ width: `${(g.nowKg / max) * 100}%` }} /></div>
                            <span className="w-16 shrink-0 text-right text-xs font-bold tabular-nums">{fmtNumber(kgToDisplay(g.nowKg, unit))} {unit}</span>
                        </div>
                    </div>
                </Link>
            ))}
            <p className="text-[11px] text-white/40">{t('progress.strengthHint')}</p>
        </div>
    );
};

// The latest medal and how many are unlocked.
const AchievementsRow = () => {
    const unlocked = useUnlocked();
    const seen = useStore(s => s.seenAchievements);
    const latest = [...unlocked.values()].sort((a, b) => b.date.localeCompare(a.date))[0];
    const medal = latest ? ACHIEVEMENTS.find(a => a.id === latest.id) : undefined;
    const unseen = [...unlocked.keys()].filter(id => !seen.includes(id)).length;
    return (
        <Link to="/logros" className="card flex items-center gap-3 p-3 hover:bg-ink-3">
            <Medal achievement={medal ?? ACHIEVEMENTS[0]} unlocked={!!medal} />
            <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{medal ? achievementTitle(medal) : t('today.firstMedal')}</p>
                <p className="text-sm text-white/50">{t('achievements.count', { n: unlocked.size, total: ACHIEVEMENTS.length })}</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-4">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(unlocked.size / ACHIEVEMENTS.length) * 100}%` }} />
                </div>
            </div>
            {unseen > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-snow">{tp('today.newMedals', unseen)}</span>}
            <ChevronRight className="shrink-0 text-white/40" />
        </Link>
    );
};

const ChallengesRow = () => (
    <Link to="/retos" className="card mt-2 flex items-center gap-3 p-3 hover:bg-ink-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-snow"><Trophy size={20} /></span>
        <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('challenges.title')}</span>
            <span className="block text-sm text-white/50">{t('challenges.cardHint')}</span>
        </span>
        <ChevronRight className="shrink-0 text-white/40" />
    </Link>
);

export default function Progress() {
    const sessions = useStore(s => s.sessions);
    const profile = useStore(s => s.profile)!;
    const unit = profile.unit;

    const records = useMemo(() => [...personalRecords(sessions.flatMap(s => s.sets)).values()], [sessions]);
    // Exercises ordered by how often they were trained.
    const exerciseIds = useMemo(() => {
        const count = new Map<string, number>();
        for (const s of sessions) for (const id of new Set(s.sets.map(x => x.exerciseId))) count.set(id, (count.get(id) ?? 0) + 1);
        return [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    }, [sessions]);
    const [picked, setPicked] = useState<string>('');
    const [historyLimit, setHistoryLimit] = useState(10);
    const exerciseId = picked || exerciseIds[0] || '';
    const bodyweight = getExercise(exerciseId)?.stepKg === 0;
    const series = useMemo(
        () => exerciseSeries(sessions, exerciseId).map(p => ({ ...p, value: bodyweight ? p.value : kgToDisplay(p.value, unit) })),
        [sessions, exerciseId, bodyweight, unit],
    );

    const weeks = weeklySeries(sessions, 8);
    const calendar = useMemo(() => trainingCalendar(sessions, 18), [sessions]);
    const thisWeek = sessionsThisWeek(sessions);
    const muscles = Object.entries(setsPerMuscle(thisWeek)).sort((a, b) => b[1] - a[1]) as [Muscle, number][];

    if (sessions.length === 0) {
        return (
            <div className="space-y-6 pb-4">
                <PageHeader tone="sky" title={t('nav.progress')} subtitle={t('progress.heroEmpty')} />
                <Section>
                    <div className="card relative overflow-hidden p-6 text-center">
                        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-orange-500/20 to-transparent" />
                        <span className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-700 text-snow shadow-lg shadow-orange-500/30"><ChartIcon size={30} /></span>
                        <p className="relative text-lg font-bold">{t('progress.empty.title')}</p>
                        <p className="relative mt-1 text-sm text-white/60">{t('progress.empty.body')}</p>
                        <Link to="/" className="btn-primary relative mt-4 w-full"><Play size={16} fill="currentColor" /> {t('progress.empty.cta')}</Link>
                    </div>
                </Section>
                <Section title={t('weightGoal.title')} action={<SourcesLink topics={['weight', 'calories']} />}><WeightGoalCard /></Section>
                <Section title={t('bw.title')}><BodyWeightCard unit={unit} /></Section>
                <Section title={t('move.title')}><MovementWeek unit={unit} /></Section>
                <Section title={t('nav.achievements')}><AchievementsRow /><ChallengesRow /></Section>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-4">
            <PageHeader tone="sky" title={t('nav.progress')} subtitle={tp('progress.count', sessions.length)}>
                <div className="grid grid-cols-3 gap-2">
                    <HeroStat value={sessions.length} label={t('progress.heroTotal')} />
                    <HeroStat value={streakWeeks(sessions)} label={t('progress.heroStreak')} />
                    <HeroStat value={records.length} label={t('progress.heroRecords')} />
                </div>
            </PageHeader>

            <Section title={t('progress.monthTitle')}><MonthCompare unit={unit} /></Section>

            <Section title={t('progress.consistency')}>
                <div className="card space-y-4 p-4">
                    <WeekBars weeks={weeks} target={profile.daysPerWeek} />
                    <TrainingCalendar weeks={calendar} />
                </div>
                <Link to="/actividad" className="mt-2 flex items-center justify-between rounded-xl px-1 py-1 text-sm font-semibold text-brand">
                    {t('activity.title')} <ChevronRight size={16} />
                </Link>
                <Link to="/resumen" className="flex items-center justify-between rounded-xl px-1 py-1 text-sm font-semibold text-brand">
                    {t('weekly.title')} <ChevronRight size={16} />
                </Link>
            </Section>

            <Section title={t('progress.volumeWeeks')}>
                <div className="card p-4"><VolumeBars weeks={weeks} format={kg => fmtVolume(kg, unit)} /></div>
            </Section>

            <Section title={t('progress.strengthTitle')}><StrengthGains unit={unit} /></Section>

            <Section title={t('weightGoal.title')} action={<SourcesLink topics={['weight', 'calories']} />}><WeightGoalCard /></Section>

            <Section title={t('bw.title')}><BodyWeightCard unit={unit} /></Section>

            <Section title={t('recovery.title')} action={<SourcesLink topics={['strength']} />}><RecoveryCard sessions={sessions} /></Section>

            <Section title={t('move.title')}><MovementWeek unit={unit} /></Section>

            <Section title={t('nav.achievements')}>
                <AchievementsRow />
                <ChallengesRow />
            </Section>

            <Section title={t('share.section')}>
                <div className="grid grid-cols-2 gap-2">
                    <Link to="/wrapped" className="flex items-center gap-2 rounded-2xl bg-gradient-to-br from-brand to-orange-600 p-3.5 font-semibold text-snow shadow-md shadow-brand/25"><Share2 size={18} /> {t('wrapped.title')}</Link>
                    <Link to="/antes-despues" className="flex items-center gap-2 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 p-3.5 font-semibold text-snow shadow-md shadow-orange-500/25"><Columns2 size={18} /> {t('compare.title')}</Link>
                </div>
            </Section>

            <Section title={bodyweight ? t('progress.bestReps') : t('progress.e1rm', { unit })}>
                <div className="card p-4">
                    <select value={exerciseId} onChange={e => setPicked(e.target.value)} aria-label={t('progress.exercise')}
                        className="mb-3 w-full rounded-xl border border-line bg-ink-3 px-3 py-2.5 text-sm outline-none focus:border-brand">
                        {exerciseIds.map(id => <option key={id} value={id}>{exerciseName(id)}</option>)}
                    </select>
                    <LineChart points={series} unit={bodyweight ? t('unit.reps') : unit} emptyText={t('progress.trendEmpty')} />
                </div>
            </Section>

            {muscles.length > 0 && (
                <Section title={t('progress.setsPerMuscle')}>
                    <div className="card space-y-2 p-4">
                        {muscles.map(([m, n]) => (
                            <div key={m} className="flex items-center gap-3 text-sm">
                                <span className="w-28 shrink-0 text-white/75">{muscleLabel(m)}</span>
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-4">
                                    <div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-orange-600" style={{ width: `${Math.min(100, (n / 20) * 100)}%` }} />
                                </div>
                                <span className="w-6 text-right tabular-nums text-white/60">{n}</span>
                            </div>
                        ))}
                        <p className="pt-1 text-xs text-white/40">{t('progress.setsReference')}</p>
                    </div>
                </Section>
            )}

            <Section title={t('section.records')}>
                <div className="card divide-y divide-line">
                    {[...records].sort((a, b) => b.bestE1rm - a.bestE1rm || b.bestReps - a.bestReps).slice(0, 10).map(r => (
                        <Link key={r.exerciseId} to={`/ejercicios/${r.exerciseId}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ink-3">
                            <span className="flex min-w-0 items-center gap-2.5">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-snow"><Trophy size={15} /></span>
                                <span className="truncate">{exerciseName(r.exerciseId)}</span>
                            </span>
                            <span className="shrink-0 text-sm tabular-nums text-white/60">
                                {r.bestWeightKg > 0
                                    ? <>{fmtNumber(kgToDisplay(r.bestWeightKg, unit))} × {r.repsAtBestWeight} · <b className="text-white">{fmtNumber(kgToDisplay(r.bestE1rm, unit))}</b> 1RM</>
                                    : <><b className="text-white">{r.bestReps}</b> {getExercise(r.exerciseId)?.timed ? 's' : t('unit.reps')}</>}
                            </span>
                        </Link>
                    ))}
                </div>
            </Section>

            <Section title={t('section.history')}>
                <div className="card divide-y divide-line">
                    {sessions.slice(0, historyLimit).map(s => (
                        <Link key={s.id} to={`/sesion/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ink-3">
                            <div className="min-w-0">
                                <p className="truncate font-medium">{sessionName(s)}</p>
                                <p className="text-xs text-white/50">{fmtDate(s.startedAt)} · {durationMin(s)} min · {tp('common.sets', s.sets.length)}</p>
                            </div>
                            <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-white/60">
                                {fmtVolume(volume(s.sets), unit)} <ChevronRight size={16} />
                            </span>
                        </Link>
                    ))}
                </div>
                {sessions.length > historyLimit && (
                    <button onClick={() => setHistoryLimit(n => n + 20)} className="btn-ghost mt-2 w-full">
                        {t('common.showMore', { n: sessions.length - historyLimit })}
                    </button>
                )}
            </Section>
        </div>
    );
}
