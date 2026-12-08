import { Bot, CalendarSync, ChevronRight, Dumbbell, Footprints, GraduationCap, Layers, Luggage, Play, Plus, Sparkles, Baby, Users, Calculator } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { confirm } from '../components/feedback';
import { GymCalculator } from '../components/GymCalculator';
import { HeroStat, PageHeader, Photo, Section } from '../components/ui';
import { namedCover, routineCovers, type Cover } from '../data/covers';
import { kindPhoto } from '../data/photos';
import { exerciseName } from '../data/exercises';
import { QUICK_WORKOUTS, TRAVEL_WORKOUTS, travelRoutine, type QuickWorkout, type TravelWorkout } from '../data/travel';
import { t, tp } from '../i18n';
import { planName, routineName } from '../lib/names';
import { weekPhase } from '../lib/plan';
import { actions, useStore } from '../store/store';
import type { Routine } from '../store/types';

const DAY_COLORS = ['from-brand to-amber-500', 'from-orange-500 to-orange-600', 'from-orange-500 to-orange-600', 'from-orange-500 to-orange-600', 'from-orange-500 to-orange-600', 'from-amber-500 to-orange-600'];

const RoutineRow = ({ routine, cover, badge, index, onStart }: { routine: Routine; cover: Cover; badge?: string; index: number; onStart: () => void }) => {
    const name = routineName(routine);
    return (
        <div className={`card flex items-stretch overflow-hidden ${badge ? 'ring-2 ring-brand/60' : ''}`}>
            <Link to={`/rutinas/${routine.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 hover:bg-ink-3">
                <span className={`relative flex h-16 w-14 shrink-0 items-end justify-start overflow-hidden rounded-2xl bg-gradient-to-br text-lg font-extrabold text-snow shadow-md ${DAY_COLORS[index % DAY_COLORS.length]}`}>
                    <img src={cover.src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: cover.position }} />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                    <span className="relative px-1.5 pb-0.5 drop-shadow">{index + 1}</span>
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{name}</span>
                        {badge && <span className="shrink-0 rounded-full bg-gradient-to-r from-brand to-amber-500 px-2 py-0.5 text-[11px] font-bold text-snow">{badge}</span>}
                    </span>
                    <span className="block truncate text-sm text-white/50">
                        {tp('common.exercises', routine.exercises.length)} · {routine.exercises.map(e => exerciseName(e.exerciseId)).slice(0, 3).join(', ')}
                    </span>
                </span>
            </Link>
            <button onClick={onStart} aria-label={t('routines.start', { name })} className="flex w-16 items-center justify-center border-l border-line hover:bg-ink-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand to-amber-500 text-snow shadow-md shadow-brand/30"><Play size={18} fill="currentColor" /></span>
            </button>
        </div>
    );
};

// Away from home: a short workout with no equipment, started in one tap.
const TravelRow = ({ workout, onStart }: { workout: TravelWorkout; onStart: () => void }) => {
    const routine = travelRoutine(workout);
    const name = routineName(routine);
    return (
        <button onClick={onStart} aria-label={t('routines.start', { name })} className="card flex w-full items-center gap-3 p-3 text-left hover:bg-ink-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-700 text-snow shadow-md shadow-orange-500/30"><Luggage size={22} /></span>
            <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{name}</span>
                <span className="block truncate text-sm text-white/50">{t('travel.line', { min: workout.minutes, n: workout.exercises.length })}</span>
            </span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-amber-500 text-snow shadow-md shadow-brand/30"><Play size={18} fill="currentColor" /></span>
        </button>
    );
};

// Quick workouts by muscle group, side by side on photos: tap to start.
const QuickCard = ({ workout, onStart }: { workout: QuickWorkout; onStart: () => void }) => {
    const name = routineName(travelRoutine(workout));
    return (
        <button onClick={onStart} aria-label={t('routines.start', { name })}
            className="relative flex h-52 w-40 shrink-0 snap-start flex-col justify-end overflow-hidden rounded-2xl bg-black p-3 text-left text-snow shadow-md active:scale-[0.98]">
            <Photo photo={namedCover(workout.cover)} />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/0" />
            <span className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-brand text-snow shadow-md shadow-black/30"><Play size={15} fill="currentColor" /></span>
            <span className="relative line-clamp-2 font-bold leading-tight">{name}</span>
            <span className="relative mt-0.5 text-xs text-snow/75">{t('quick.line', { min: workout.minutes, n: workout.exercises.length })}</span>
        </button>
    );
};

const QuickWorkouts = ({ onStart }: { onStart: (w: QuickWorkout) => void }) => {
    const [place, setPlace] = useState<'gym' | 'home'>('gym');
    return (
        <Section title={t('quick.title')}>
            <div className="mb-3 flex items-center justify-between gap-3">
                <p className="min-w-0 text-xs text-white/50">{t('quick.hint')}</p>
                <div role="tablist" className="flex shrink-0 rounded-full bg-ink-3 p-1 text-xs font-semibold">
                    {(['gym', 'home'] as const).map(p => (
                        <button key={p} role="tab" aria-selected={place === p} onClick={() => setPlace(p)}
                            className={`rounded-full px-3 py-1.5 transition ${place === p ? 'bg-brand text-snow shadow' : 'text-white/60'}`}>{t(`quick.${p}`)}</button>
                    ))}
                </div>
            </div>
            <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                {QUICK_WORKOUTS.filter(w => w.place === place).map(w => <QuickCard key={w.id} workout={w} onStart={() => onStart(w)} />)}
            </div>
        </Section>
    );
};

// A photo tile: the icon keeps its colour, the text sits on a dark fade.
const Explore = ({ to, icon, title, hint, color, photo }: { to: string; icon: ReactNode; title: string; hint: string; color: string; photo: Cover }) => (
    <Link to={to} className="relative flex min-h-[10.5rem] flex-col justify-end gap-1 overflow-hidden rounded-2xl bg-black p-3.5 text-snow shadow-md active:scale-[0.98]">
        <Photo photo={photo} />
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/5" />
        <span className={`absolute left-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-snow shadow-md ${color}`}>{icon}</span>
        <span className="relative font-semibold leading-tight">{title}</span>
        <span className="relative line-clamp-2 text-xs text-snow/75">{hint}</span>
    </Link>
);

export default function Routines() {
    const { plan, routines, active } = useStore();
    const navigate = useNavigate();
    const [calc, setCalc] = useState(false);
    const planRoutines = plan ? plan.routineIds.map(id => routines.find(r => r.id === id)).filter((r): r is Routine => !!r) : [];
    const custom = routines.filter(r => r.source === 'custom');
    const planCovers = routineCovers(planRoutines);
    const customCovers = routineCovers(custom);

    const start = async (id: string, given?: Routine) => {
        if (active && (active.routineId === id || !(await confirm({ title: t('active.confirm.title'), message: t('active.confirm.message'), confirmLabel: t('active.confirm.start'), danger: true })))) {
            navigate('/entreno');
            return;
        }
        actions.startWorkout(id, given);
        navigate('/entreno');
    };

    return (
        <div className="space-y-6 pb-4">
            <PageHeader tone="violet" title={t('nav.routines')} subtitle={plan ? planName(plan) : undefined} action={
                <Link to="/rutinas/nueva" className="flex items-center gap-1 rounded-full bg-snow px-3.5 py-2 text-sm font-bold text-orange-700 shadow-lg"><Plus size={18} /> {t('routines.new')}</Link>
            }>
                <div className="grid grid-cols-3 gap-2">
                    <HeroStat value={planRoutines.length} label={t('routines.statDays')} />
                    <HeroStat value={plan?.week ?? 1} label={t('routines.statWeek')} />
                    <HeroStat value={custom.length} label={t('routines.statMine')} />
                </div>
            </PageHeader>

            {/* Used all the time: one tap from the tab. */}
            <Section>
                <div className="grid grid-cols-2 gap-2">
                    <Link to="/ejercicios" className="card flex items-center gap-2.5 p-3 hover:bg-ink-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-700 text-snow"><Dumbbell size={20} /></span>
                        <span className="min-w-0 font-semibold leading-tight">{t('routines.library')}</span>
                    </Link>
                    <Link to="/programas" className="card flex items-center gap-2.5 p-3 hover:bg-ink-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-amber-500 text-snow"><Layers size={20} /></span>
                        <span className="min-w-0 font-semibold leading-tight">{t('programs.title')}</span>
                    </Link>
                </div>
            </Section>

            {plan && (
                <Section title={t('routines.yourPlan', { name: planName(plan) })}>
                    <div className="space-y-2">
                        {planRoutines.map((r, i) => (
                            <RoutineRow key={r.id} routine={r} cover={planCovers[i]} index={i} badge={i === plan.nextIndex ? t('routines.next') : undefined} onStart={() => start(r.id)} />
                        ))}
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-white/55"><CalendarSync size={14} className="mt-px shrink-0 text-orange-400" /> {t('plan.weekLine', { week: plan.week ?? 1, phase: t(`plan.phase.${weekPhase(plan.week ?? 1)}`) })}</p>
                    <p className="mt-1 text-xs text-white/40">{t('routines.tapToEdit')}</p>
                </Section>
            )}

            <QuickWorkouts onStart={w => void start(w.id, travelRoutine(w))} />

            <Section title={t('routines.mine')}>
                {custom.length ? (
                    <div className="space-y-2">
                        {custom.map((r, i) => <RoutineRow key={r.id} routine={r} cover={customCovers[i]} index={i + planRoutines.length} onStart={() => start(r.id)} />)}
                    </div>
                ) : (
                    <Link to="/rutinas/nueva" className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-orange-400/40 bg-orange-500/5 p-4 hover:bg-orange-500/10">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-snow"><Plus size={24} /></span>
                        <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{t('routines.createOwn')}</span>
                            <span className="block text-sm text-white/55">{t('routines.createOwnHint')}</span>
                        </span>
                        <ChevronRight className="shrink-0 text-orange-400" />
                    </Link>
                )}
            </Section>

            <Section title={t('travel.title')}>
                <div className="space-y-2">
                    {TRAVEL_WORKOUTS.map(w => <TravelRow key={w.id} workout={w} onStart={() => start(w.id, travelRoutine(w))} />)}
                </div>
            </Section>

            {/* Tools: things that do something for you. */}
            <Section title={t('routines.tools')}>
                <div className="grid grid-cols-2 gap-2">
                    <Explore to="/entrenador" icon={<Bot size={20} />} title={t('trainer.title')} hint={t('trainer.routinesHint')} color="from-orange-500 to-orange-700 shadow-orange-500/30" photo={namedCover('espalda-5')} />
                    <Explore to="/entrenadores" icon={<Users size={20} />} title={t('trainers.card')} hint={t('trainers.cardHint')} color="from-orange-500 to-orange-700 shadow-orange-500/30" photo={namedCover('hombros-1')} />
                    <Explore to="/movimiento" icon={<Footprints size={20} />} title={t('move.title')} hint={t('move.card')} color="from-orange-500 to-orange-700 shadow-orange-500/30" photo={kindPhoto('run')} />
                    <button onClick={() => setCalc(true)} className="relative flex min-h-[10.5rem] flex-col justify-end gap-1 overflow-hidden rounded-2xl bg-gradient-to-br from-orange-600 to-orange-900 p-3.5 text-left text-snow shadow-md active:scale-[0.98]">
                        <span className="absolute left-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-snow/15 text-snow"><Calculator size={20} /></span>
                        <span className="relative font-semibold leading-tight">{t('calc.title')}</span>
                        <span className="relative line-clamp-2 text-xs text-snow/75">{t('calc.hint')}</span>
                    </button>
                </div>
            </Section>
            {calc && <GymCalculator open onClose={() => setCalc(false)} />}

            {/* Content: things to read and follow. */}
            <Section title={t('learn.title')}>
                <div className="grid grid-cols-2 gap-2">
                    <Explore to="/aprende" icon={<GraduationCap size={20} />} title={t('learn.cardTitle')} hint={t('learn.cardHint')} color="from-orange-500 to-orange-700 shadow-orange-500/30" photo={namedCover('isquios-1')} />
                    <Explore to="/mujeres" icon={<Sparkles size={20} />} title={t('women.card')} hint={t('women.cardHint')} color="from-orange-500 to-orange-600 shadow-orange-500/30" photo={namedCover('gluteos-1')} />
                    <Explore to="/mama" icon={<Baby size={20} />} title={t('mom.card')} hint={t('mom.cardHint')} color="from-orange-400 to-orange-600 shadow-orange-400/30" photo={namedCover('core-1')} />
                </div>
            </Section>
        </div>
    );
}
