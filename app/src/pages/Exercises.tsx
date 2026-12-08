import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExerciseDemo } from '../components/ExerciseDemo';
import { Section } from '../components/ui';
import { muscleCover } from '../data/covers';
import { equipmentLabel, EXERCISES, exerciseName, LIBRARY, MUSCLE_ORDER, muscleLabel, type Exercise, type Muscle } from '../data/exercises';
import { t, tp } from '../i18n';
import { useStore } from '../store/store';

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Matches the name in the app's language and, for the library, in English too.
const matches = (e: Exercise, q: string) => !q || normalize(exerciseName(e.id)).includes(q) || (e.kind === 'library' && normalize(e.name.en).includes(q));
const PAGE = 60;

export default function Exercises() {
    const sessions = useStore(s => s.sessions);
    const navigate = useNavigate();
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<'core' | 'library'>('core');
    const [libMuscle, setLibMuscle] = useState<Muscle | 'todos'>('todos');
    const [limit, setLimit] = useState(PAGE);
    const done = useMemo(() => new Set(sessions.flatMap(s => s.sets.map(x => x.exerciseId))), [sessions]);

    const groups = useMemo(() => {
        const q = normalize(query.trim());
        const map = new Map<Muscle, typeof EXERCISES>();
        for (const e of EXERCISES) {
            if (q && !normalize(exerciseName(e.id)).includes(q)) continue;
            map.set(e.muscle, [...(map.get(e.muscle) ?? []), e]);
        }
        return MUSCLE_ORDER.filter(m => map.has(m)).map(m => [m, map.get(m)!] as const);
    }, [query]);
    const library = useMemo(() => {
        const q = normalize(query.trim());
        return LIBRARY.filter(e => (libMuscle === 'todos' || e.muscle === libMuscle) && matches(e, q))
            .sort((a, b) => exerciseName(a.id).localeCompare(exerciseName(b.id)));
    }, [query, libMuscle]);
    const libraryHits = useMemo(() => {
        const q = normalize(query.trim());
        return q ? LIBRARY.filter(e => matches(e, q)).length : 0;
    }, [query]);
    const show = (next: 'core' | 'library') => { setTab(next); setLimit(PAGE); };

    return (
        <div className="space-y-5">
            <header className="flex items-center gap-2 px-2 pt-4">
                <button onClick={() => navigate(-1)} aria-label={t('common.back')} className="rounded-lg p-2 text-white/60 hover:bg-ink-3 hover:text-white"><ChevronLeft size={22} /></button>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">{t('nav.exercises')}</h1>
                    <p className="text-sm text-white/55">{tp('exercises.subtitle', EXERCISES.length)}</p>
                </div>
            </header>
            <Section>
                <label className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 px-3 py-2.5">
                    <Search size={18} className="text-white/40" />
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('common.search')} aria-label={t('picker.search')}
                        className="w-full bg-transparent text-sm outline-none placeholder:text-white/35" />
                </label>
                <div role="tablist" className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-ink-2 p-1">
                    {(['core', 'library'] as const).map(k => (
                        <button key={k} role="tab" aria-selected={tab === k} onClick={() => show(k)}
                            className={`rounded-lg py-2 text-sm font-semibold ${tab === k ? 'bg-ink-3 text-white' : 'text-white/50'}`}>
                            {k === 'core' ? t('exercises.tabCore', { n: EXERCISES.length }) : t('exercises.tabLibrary', { n: LIBRARY.length })}
                        </button>
                    ))}
                </div>
            </Section>
            {tab === 'library' && (
                <>
                    <div className="-mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                        {(['todos', ...MUSCLE_ORDER] as (Muscle | 'todos')[]).map(m => (
                            <button key={m} onClick={() => { setLibMuscle(m); setLimit(PAGE); }} className={`chip shrink-0 ${libMuscle === m ? 'chip-on' : ''}`}>
                                {m === 'todos' ? t('common.all') : muscleLabel(m)}
                            </button>
                        ))}
                    </div>
                    <Section>
                        <p className="mb-2 px-1 text-xs text-white/45">{t('exercises.libraryNote')}</p>
                        {library.length > 0 ? (
                            <div className="card divide-y divide-line">
                                {library.slice(0, limit).map(e => (
                                    <Link key={e.id} to={`/ejercicios/${e.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-ink-3">
                                        <ExerciseDemo id={e.id} name={exerciseName(e.id)} variant="thumb" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate">{exerciseName(e.id)}</span>
                                            <span className="text-xs text-white/45">{muscleLabel(e.muscle)} · {equipmentLabel(e.equipment)}{done.has(e.id) ? ` · ${t('exercises.withHistory')}` : ''}</span>
                                        </span>
                                        <ChevronRight size={16} className="shrink-0 text-white/30" />
                                    </Link>
                                ))}
                            </div>
                        ) : <p className="px-4 text-center text-sm text-white/50">{t('common.noResults')}</p>}
                        {library.length > limit && (
                            <button onClick={() => setLimit(l => l + PAGE)} className="btn-ghost mt-3 w-full">{t('common.showMore', { n: library.length - limit })}</button>
                        )}
                    </Section>
                </>
            )}
            {tab === 'core' && !query && (
                <nav aria-label={t('exercises.byMuscle')} className="-mt-1 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                    {groups.map(([muscle, list]) => {
                        const cover = muscleCover(muscle);
                        return (
                            <a key={muscle} href={`#m-${muscle}`} onClick={ev => { ev.preventDefault(); document.getElementById(`m-${muscle}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                                className="relative h-36 w-28 shrink-0 snap-start overflow-hidden rounded-2xl bg-black shadow-md active:scale-[0.97]">
                                <img src={cover.src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: cover.position }} />
                                <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                                <span className="absolute inset-x-2 bottom-2 text-snow">
                                    <span className="block text-sm font-bold leading-tight">{muscleLabel(muscle)}</span>
                                    <span className="block text-[11px] text-snow/70">{tp('common.exercises', list.length)}</span>
                                </span>
                            </a>
                        );
                    })}
                </nav>
            )}
            {tab === 'core' && groups.map(([muscle, list]) => (
                <Section key={muscle} id={`m-${muscle}`} title={muscleLabel(muscle)}>
                    <div className="card divide-y divide-line">
                        {list.map(e => (
                            <Link key={e.id} to={`/ejercicios/${e.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-ink-3">
                                <ExerciseDemo id={e.id} name={exerciseName(e.id)} variant="thumb" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate">{exerciseName(e.id)}</span>
                                    <span className="text-xs text-white/45">{equipmentLabel(e.equipment)}{done.has(e.id) ? ` · ${t('exercises.withHistory')}` : ''}</span>
                                </span>
                                <ChevronRight size={16} className="shrink-0 text-white/30" />
                            </Link>
                        ))}
                    </div>
                </Section>
            ))}
            {tab === 'core' && groups.length === 0 && <p className="px-4 text-center text-sm text-white/50">{t('common.noResults')}</p>}
            {tab === 'core' && libraryHits > 0 && (
                <Section>
                    <button onClick={() => show('library')} className="card flex w-full items-center justify-between px-4 py-3 text-left hover:bg-ink-3">
                        <span className="text-sm font-medium">{tp('exercises.inLibrary', libraryHits)}</span>
                        <ChevronRight size={16} className="text-white/30" />
                    </button>
                </Section>
            )}
        </div>
    );
}
