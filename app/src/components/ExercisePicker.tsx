import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { alternativesFor, equipmentLabel, EXERCISES, exerciseName, LIBRARY, MUSCLE_ORDER, muscleLabel, type Exercise, type Muscle } from '../data/exercises';
import { t } from '../i18n';
import { ExerciseDemo } from './ExerciseDemo';
import { Sheet } from './ui';

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Search and filter the exercises. With `swapFor`, alternatives for that
// exercise are listed first. Searching (or picking a muscle) also lists
// matches from the full library below the curated ones.
export const ExercisePicker = ({ open, onClose, onPick, swapFor, title }: {
    open: boolean;
    onClose: () => void;
    onPick: (exerciseId: string) => void;
    swapFor?: string;
    title?: string;
}) => {
    const [query, setQuery] = useState('');
    const [muscle, setMuscle] = useState<Muscle | 'todos'>('todos');

    const list = useMemo(() => {
        const base = swapFor ? [...alternativesFor(swapFor), ...EXERCISES.filter(e => !alternativesFor(swapFor).includes(e) && e.id !== swapFor)] : EXERCISES;
        const q = normalize(query.trim());
        return base.filter(e => (muscle === 'todos' || e.muscle === muscle) && (!q || normalize(exerciseName(e.id)).includes(q)));
    }, [query, muscle, swapFor]);
    const extra = useMemo(() => {
        const q = normalize(query.trim());
        if (q.length < 2 && muscle === 'todos') return [];
        return LIBRARY.filter(e => (muscle === 'todos' || e.muscle === muscle)
            && (!q || normalize(exerciseName(e.id)).includes(q) || normalize(e.name.en).includes(q)));
    }, [query, muscle]);
    const [extraLimit, setExtraLimit] = useState(40);

    const pick = (id: string) => {
        onPick(id);
        setQuery('');
        onClose();
    };

    return (
        <Sheet open={open} onClose={onClose} title={title ?? t('picker.add')}>
            <label className="mb-3 flex items-center gap-2 rounded-xl border border-line bg-ink px-3 py-2.5">
                <Search size={18} className="text-white/40" />
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('picker.search')}
                    className="w-full bg-transparent text-sm outline-none placeholder:text-white/35" aria-label={t('picker.search')} />
            </label>
            <div className="-mx-5 mb-3 flex gap-2 overflow-x-auto px-5 pb-1">
                {(['todos', ...MUSCLE_ORDER] as (Muscle | 'todos')[]).map(m => (
                    <button key={m} onClick={() => setMuscle(m)} className={`chip shrink-0 ${muscle === m ? 'chip-on' : ''}`}>
                        {m === 'todos' ? t('common.all') : muscleLabel(m)}
                    </button>
                ))}
            </div>
            <ul className="divide-y divide-line">
                {list.map(e => <Row key={e.id} e={e} onPick={pick} />)}
                {list.length === 0 && extra.length === 0 && <li className="py-6 text-center text-sm text-white/50">{t('common.noResults')}</li>}
            </ul>
            {extra.length > 0 && (
                <>
                    <p className="label mb-1 mt-5">{t('picker.library', { n: extra.length })}</p>
                    <ul className="divide-y divide-line">
                        {extra.slice(0, extraLimit).map(e => <Row key={e.id} e={e} onPick={pick} />)}
                    </ul>
                    {extra.length > extraLimit && (
                        <button onClick={() => setExtraLimit(l => l + 40)} className="btn-ghost mt-3 w-full">{t('common.showMore', { n: extra.length - extraLimit })}</button>
                    )}
                </>
            )}
        </Sheet>
    );
};

const Row = ({ e, onPick }: { e: Exercise; onPick: (id: string) => void }) => (
    <li>
        <button onClick={() => onPick(e.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:text-brand-strong">
            <ExerciseDemo id={e.id} name={exerciseName(e.id)} variant="thumb" />
            <span className="min-w-0 flex-1 font-medium">{exerciseName(e.id)}</span>
            <span className="shrink-0 text-xs text-white/45">{muscleLabel(e.muscle)} · {equipmentLabel(e.equipment)}</span>
        </button>
    </li>
);
