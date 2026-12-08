import { ChevronLeft, Crown, Globe, Keyboard, Loader2, PenLine, Plus, ScanBarcode, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from '../components/feedback';
import { Section, Sheet } from '../components/ui';
import { FOOD_CATEGORIES, FOOD_EMOJI, FOODS, foodMacros, foodName, foodTags, portionLabel, type Food, type FoodCategory } from '../data/foods';
import { t, type Key } from '../i18n';
import { lookupBarcode, scanBarcode, validBarcode } from '../lib/barcode';
import { catalogByBarcode, createCatalogFood, FEW_RESULTS, localHits, mergeHits, myFoodToFood, rememberFood, searchCatalog, searchOff, searchUsda, valuesAddUp, type FoodHit, type FoodOrigin } from '../lib/foodSearch';
import { fmtNumber, parseDecimal } from '../lib/format';
import { usePremiumActive } from '../lib/premium';
import { actions, getState, useStore } from '../store/store';

// Food table: what a portion (or 100 g) of a food brings, and a quick way to
// log it. The search goes in layers (lib/foodSearch.ts): the app's table,
// the shared catalog, then Open Food Facts and USDA; people add what's missing.

type Sort = 'name' | 'protein' | 'carbs' | 'kcal';
const SORTS: Sort[] = ['name', 'protein', 'carbs', 'kcal'];

const MacroBar = ({ label, grams, kcalShare, color }: { label: string; grams: number; kcalShare: number; color: string }) => (
    <div>
        <div className="mb-1 flex justify-between text-sm">
            <span className="font-medium">{label}</span>
            <span className="tabular-nums text-white/70"><b className="text-white">{fmtNumber(grams)} g</b> · {Math.round(kcalShare * 100)} %</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-ink-4">
            <div className={`h-full rounded-full ${color} transition-[width] duration-500`} style={{ width: `${Math.min(kcalShare * 100, 100)}%` }} />
        </div>
    </div>
);

// Where a food comes from, under its name.
const ORIGIN_LABEL: Record<Exclude<FoodOrigin, 'table'>, Key> = { mine: 'foods.origin.mine', catalog: 'foods.origin.catalog', off: 'barcode.source', usda: 'foods.origin.usda' };
const originText = (hit: FoodHit) => (hit.origin === 'table' ? '' : t(hit.pending ? 'foods.origin.pending' : ORIGIN_LABEL[hit.origin]));

const FoodSheet = ({ hit, onClose }: { hit: FoodHit | null; onClose: () => void }) => {
    const food = hit?.food ?? null;
    const [amount, setAmount] = useState<'portion' | '100' | 'custom'>('portion');
    const [custom, setCustom] = useState('');
    useEffect(() => {
        setAmount('portion');
        setCustom('');
    }, [food]);
    if (!food) return null;

    const customGrams = parseDecimal(custom);
    const grams = amount === 'portion' ? food.portion.grams : amount === '100' ? 100 : Number.isFinite(customGrams) && customGrams > 0 ? Math.min(customGrams, 5000) : 0;
    const m = foodMacros(food, grams);
    const energy = m.protein * 4 + m.carbs * 4 + m.fat * 9 || 1;

    const add = () => {
        actions.addMeal({
            name: `${foodName(food)} (${fmtNumber(grams)} g)`, source: 'manual', date: new Date().toISOString(),
            kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat,
        });
        toast(t('meal.added'));
        // The catalog grows: a food from Open Food Facts or USDA is kept for everyone.
        if (hit) void rememberFood(hit);
        onClose();
    };

    return (
        <Sheet open onClose={onClose} title={foodName(food)}>
            {hit && hit.origin !== 'table' ? (
                <p className="mb-4 flex items-center gap-2 text-sm text-white/55">
                    {hit.ref?.source === 'off' ? <ScanBarcode size={18} aria-hidden /> : <span className="text-xl" aria-hidden>{FOOD_EMOJI[food.category]}</span>}
                    {[hit.brand, originText(hit)].filter(Boolean).join(' · ')}
                </p>
            ) : (
                <p className="mb-4 flex items-center gap-2 text-sm text-white/55">
                    <span className="text-xl" aria-hidden>{FOOD_EMOJI[food.category]}</span> {t(`foods.cat.${food.category}`)}
                </p>
            )}

            <div role="radiogroup" aria-label={t('foods.amount')} className="mb-3 flex flex-wrap gap-2">
                <button role="radio" aria-checked={amount === 'portion'} onClick={() => setAmount('portion')} className={`chip ${amount === 'portion' ? 'chip-on' : ''}`}>
                    {portionLabel(food)} ({fmtNumber(food.portion.grams)} g)
                </button>
                <button role="radio" aria-checked={amount === '100'} onClick={() => setAmount('100')} className={`chip ${amount === '100' ? 'chip-on' : ''}`}>100 g</button>
                <button role="radio" aria-checked={amount === 'custom'} onClick={() => setAmount('custom')} className={`chip ${amount === 'custom' ? 'chip-on' : ''}`}>{t('foods.custom')}</button>
            </div>
            {amount === 'custom' && (
                <label className="mb-3 flex items-center gap-2">
                    <input autoFocus value={custom} onChange={e => setCustom(e.target.value)} inputMode="decimal" placeholder="150" aria-label={t('foods.grams')}
                        className="w-28 rounded-xl border border-line bg-ink px-3 py-2.5 tabular-nums outline-none focus:border-brand" />
                    <span className="text-white/60">g</span>
                </label>
            )}

            <div className="card mb-4 p-4">
                <p className="text-4xl font-extrabold tabular-nums">{fmtNumber(m.kcal)} <span className="text-base font-medium text-white/50">kcal</span></p>
                <div className="mt-4 space-y-3">
                    <MacroBar label={t('macro.protein')} grams={m.protein} kcalShare={(m.protein * 4) / energy} color="bg-brand" />
                    <MacroBar label={t('macro.carbs')} grams={m.carbs} kcalShare={(m.carbs * 4) / energy} color="bg-sky-400" />
                    <MacroBar label={t('macro.fat')} grams={m.fat} kcalShare={(m.fat * 9) / energy} color="bg-amber-300" />
                </div>
                <p className="mt-3 flex justify-between border-t border-line pt-3 text-sm">
                    <span className="text-white/60">{t('foods.fiber')}</span>
                    <span className="font-semibold tabular-nums">{fmtNumber(m.fiber)} g</span>
                </p>
            </div>

            {foodTags(food).length > 0 && (
                <ul className="mb-4 flex flex-wrap gap-2">
                    {foodTags(food).map(tag => <li key={tag} className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong">{t(`foods.tag.${tag}`)}</li>)}
                </ul>
            )}

            <p className="mb-4 text-xs text-white/45">
                {t('foods.per100', { kcal: fmtNumber(food.per100.kcal), p: fmtNumber(food.per100.protein), c: fmtNumber(food.per100.carbs), f: fmtNumber(food.per100.fat) })}
                {food.alcohol && <> {t('foods.alcohol')}</>}
            </p>

            <button className="btn-primary w-full" disabled={grams <= 0} onClick={add}><Plus size={18} /> {t('foods.add')}</button>
        </Sheet>
    );
};

// A food or home dish the person adds: theirs at once, and for everyone once
// the team approves it. Values per portion (what a label or a recipe says).
const CreateFoodSheet = ({ open, initialName, onClose, onCreated }: { open: boolean; initialName: string; onClose: () => void; onCreated: (hit: FoodHit) => void }) => {
    const [name, setName] = useState('');
    const [brand, setBrand] = useState('');
    const [dish, setDish] = useState(true);
    const [category, setCategory] = useState<FoodCategory>('dishes');
    const [portion, setPortion] = useState('');
    const [grams, setGrams] = useState('');
    const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open) return;
        setName(initialName.trim()); setBrand(''); setDish(true); setCategory('dishes'); setPortion(''); setGrams('');
        setValues({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
    }, [open, initialName]);

    const num = (v: string) => {
        const x = parseDecimal(v);
        return Number.isFinite(x) && x >= 0 ? x : NaN;
    };
    const g = num(grams);
    const m = { kcal: num(values.kcal), protein: num(values.protein), carbs: num(values.carbs), fat: num(values.fat), fiber: values.fiber.trim() ? num(values.fiber) : 0 };
    const complete = name.trim().length >= 2 && g >= 1 && g <= 2000 && Object.values(m).every(Number.isFinite);
    const addsUp = complete && valuesAddUp(m);

    const save = async (e: FormEvent) => {
        e.preventDefault();
        if (!complete || busy) return;
        if (!addsUp) {
            toast(t('foods.create.badValues'), 5000);
            return;
        }
        const k = 100 / g;
        const r1 = (x: number) => Math.round(x * 10) / 10;
        const per100 = { kcal: Math.round(m.kcal * k), protein: r1(m.protein * k), carbs: r1(m.carbs * k), fat: r1(m.fat * k), fiber: r1(m.fiber * k) };
        if (per100.kcal > 950 || per100.protein + per100.carbs + per100.fat + per100.fiber > 105) {
            toast(t('foods.create.badValues'), 5000);
            return;
        }
        const food = { name: name.trim(), brand: brand.trim(), category: dish ? 'dishes' as const : category, per100, portion: { grams: Math.round(g), label: portion.trim() || t('foods.create.onePortion') }, dish };
        setBusy(true);
        // Saved on the phone first: it can be used right away, even offline.
        const id = actions.addMyFood(food);
        try {
            actions.setMyFoodCatalogId(id, await createCatalogFood(food));
            toast(t('foods.create.sent'), 4500);
        } catch (err) {
            toast(t((err as Error).message === 'too_many' ? 'foods.create.tooMany' : 'foods.create.savedHere'), 4500);
        } finally {
            setBusy(false);
        }
        const mine = getState().myFoods?.find(f => f.id === id);
        if (mine) onCreated({ food: myFoodToFood(mine), origin: 'mine', brand: mine.brand || undefined });
    };

    const field = (key: keyof typeof values, label: string, unit: string) => (
        <label className="block">
            <span className="text-xs text-white/55">{label}</span>
            <span className="mt-1 flex items-center gap-1.5">
                <input value={values[key]} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} inputMode="decimal" aria-label={label}
                    className="w-full min-w-0 rounded-xl border border-line bg-ink px-3 py-2.5 tabular-nums outline-none focus:border-brand" />
                <span className="text-sm text-white/45">{unit}</span>
            </span>
        </label>
    );

    return (
        <Sheet open={open} onClose={onClose} title={t('foods.create.title')}>
            <form onSubmit={save} className="space-y-3">
                <p className="text-sm text-white/60">{t('foods.create.intro')}</p>
                <div role="radiogroup" aria-label={t('foods.create.kind')} className="grid grid-cols-2 gap-1 rounded-xl bg-ink p-1">
                    {([true, false] as const).map(d => (
                        <button key={String(d)} type="button" role="radio" aria-checked={dish === d} onClick={() => setDish(d)}
                            className={`rounded-lg py-2 text-sm font-medium ${dish === d ? 'bg-ink-3 text-white' : 'text-white/50'}`}>{t(d ? 'foods.create.dish' : 'foods.create.product')}</button>
                    ))}
                </div>
                <label className="block">
                    <span className="label">{t('foods.create.name')}</span>
                    <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder={t(dish ? 'foods.create.dishPlaceholder' : 'foods.create.productPlaceholder')}
                        className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                </label>
                {!dish && (
                    <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                            <span className="label">{t('foods.create.brand')}</span>
                            <input value={brand} onChange={e => setBrand(e.target.value)} maxLength={80} className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                        </label>
                        <label className="block">
                            <span className="label">{t('foods.create.category')}</span>
                            <select value={category} onChange={e => setCategory(e.target.value as FoodCategory)} className="mt-1 w-full rounded-xl border border-line bg-ink px-2 py-2.5 outline-none focus:border-brand">
                                {FOOD_CATEGORIES.filter(c => c !== 'dishes').map(c => <option key={c} value={c}>{t(`foods.cat.${c}`)}</option>)}
                            </select>
                        </label>
                    </div>
                )}
                <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <label className="block">
                        <span className="label">{t('foods.create.portion')}</span>
                        <input value={portion} onChange={e => setPortion(e.target.value)} maxLength={40} placeholder={t(dish ? 'foods.create.portionDish' : 'foods.create.portionProduct')}
                            className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                    </label>
                    <label className="block">
                        <span className="label">{t('foods.grams')}</span>
                        <input value={grams} onChange={e => setGrams(e.target.value)} inputMode="decimal" placeholder="350" aria-label={t('foods.create.portionGrams')}
                            className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 tabular-nums outline-none focus:border-brand" />
                    </label>
                </div>
                <p className="label pt-1">{t('foods.create.perPortion')}</p>
                <div className="grid grid-cols-2 gap-2">
                    {field('kcal', t('foods.create.kcal'), 'kcal')}
                    {field('protein', t('macro.protein'), 'g')}
                    {field('carbs', t('macro.carbs'), 'g')}
                    {field('fat', t('macro.fat'), 'g')}
                    {field('fiber', t('foods.create.fiber'), 'g')}
                </div>
                {complete && !addsUp && <p role="alert" className="text-sm text-orange-400">{t('foods.create.badValues')}</p>}
                <button type="submit" disabled={!complete || busy} className="btn-primary w-full"><Plus size={18} /> {t('foods.create.save')}</button>
                <p className="text-xs text-white/45">{t('foods.create.review')}</p>
            </form>
        </Sheet>
    );
};

const NO_FOODS: never[] = [];

export default function Foods() {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<FoodCategory | null>(null);
    const [sort, setSort] = useState<Sort>('name');
    const [per100, setPer100] = useState(false);
    const [open, setOpen] = useState<FoodHit | null>(null);
    const [typing, setTyping] = useState(false);
    const [creating, setCreating] = useState(false);
    const myFoods = useStore(s => s.myFoods ?? NO_FOODS);
    // The barcode scanner is Premium: otherwise it opens Premium.
    const premium = usePremiumActive();
    const unlock = () => {
        toast(t('barcode.locked'), 3500);
        navigate('/premium');
    };
    const [code, setCode] = useState('');
    const [params, setParams] = useSearchParams();

    // The shared catalog, then the open databases (when the first layers find little).
    const [catalog, setCatalog] = useState<FoodHit[]>([]);
    const [outside, setOutside] = useState<FoodHit[]>([]);
    const [searching, setSearching] = useState<'catalog' | 'outside' | null>(null);
    const [askedOutside, setAskedOutside] = useState('');
    const latest = useRef('');

    const local = useMemo(() => localHits(query, category, myFoods), [query, category, myFoods]);
    const q = query.trim();

    const searchOutside = async (text: string) => {
        setAskedOutside(text);
        setSearching('outside');
        const [off, usda] = await Promise.all([searchOff(text).catch(() => []), searchUsda(text).catch(() => [])]);
        if (latest.current !== text) return;
        setOutside(mergeHits(off, usda));
        setSearching(null);
    };

    useEffect(() => {
        latest.current = q;
        setCatalog([]);
        setOutside([]);
        setAskedOutside('');
        if (q.length < 2) {
            setSearching(null);
            return;
        }
        setSearching('catalog');
        const timer = window.setTimeout(async () => {
            const found = await searchCatalog(q).catch(() => []);
            if (latest.current !== q) return;
            setCatalog(found);
            setSearching(null);
            const firstLayers = mergeHits(localHits(q, null, getState().myFoods ?? []), found);
            if (q.length >= 3 && firstLayers.length < FEW_RESULTS) void searchOutside(q);
        }, 350);
        return () => window.clearTimeout(timer);
    }, [q]);

    const show = (hit: FoodHit | null) => setOpen(hit);

    // A packaged food by its barcode: our catalog first, then Open Food Facts.
    const find = async (barcode: string) => {
        toast(t('barcode.searching'), 1500);
        const saved = await catalogByBarcode(barcode);
        if (saved) {
            setTyping(false);
            show(saved);
            return;
        }
        try {
            const found = await lookupBarcode(barcode);
            if (found === 'notFound' || found === 'noNutrition') toast(t(`barcode.${found}`), 4500);
            else {
                setTyping(false);
                show({ food: found.food, origin: 'off', brand: found.brand || undefined, ref: { source: 'off', code: barcode } });
            }
        } catch {
            toast(t('barcode.failed'), 4000);
        }
    };
    const scan = async () => {
        try {
            const barcode = await scanBarcode();
            if (barcode) await find(barcode);
        } catch (e) {
            // Closed by hand: nothing to do. No camera (or no permission): the number can be typed.
            if (!/cancel/i.test(String((e as Error)?.message ?? e))) setTyping(true);
        }
    };
    // From Nutrition's "scan" shortcut.
    useEffect(() => {
        if (params.get('escanear') !== '1') return;
        setParams({}, { replace: true });
        if (premium) void scan();
        else unlock();
    }, []);

    const hits = useMemo(() => {
        const inCategory = (h: FoodHit) => !category || h.food.category === category;
        const list = mergeHits(local, catalog.filter(inCategory), outside.filter(inCategory));
        // Sorted by what the list shows: a serving, or 100 g. Without a search,
        // the table by name; with one, the layers keep their order unless sorted.
        const shown = (f: Food) => foodMacros(f, per100 ? 100 : f.portion.grams);
        const by: Record<Sort, (a: FoodHit, b: FoodHit) => number> = {
            name: (a, b) => (q ? 0 : foodName(a.food).localeCompare(foodName(b.food))),
            protein: (a, b) => shown(b.food).protein - shown(a.food).protein,
            carbs: (a, b) => shown(a.food).carbs - shown(b.food).carbs,
            kcal: (a, b) => shown(a.food).kcal - shown(b.food).kcal,
        };
        return [...list].sort(by[sort]);
    }, [local, catalog, outside, category, sort, per100, q]);

    const canAskOutside = q.length >= 3 && askedOutside !== q && searching === null;

    return (
        <div className="space-y-4 pb-4">
            <header className="flex items-center gap-2 px-2 pt-4">
                <button onClick={() => navigate(-1)} aria-label={t('common.back')} className="rounded-lg p-2 text-white/60 hover:bg-ink-3 hover:text-white"><ChevronLeft size={22} /></button>
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight">{t('foods.title')}</h1>
                    <p className="text-sm text-white/50">{t('foods.subtitle', { n: FOODS.length })}</p>
                </div>
            </header>

            <Section>
                <div className="mb-3 flex gap-2">
                    <button onClick={() => (premium ? void scan() : unlock())} className="btn-primary flex-1"><ScanBarcode size={18} /> {t('barcode.scan')}{!premium && <Crown size={15} aria-label="Premium" />}</button>
                    <button onClick={() => (premium ? setTyping(true) : unlock())} aria-label={t('barcode.type')} className="btn-ghost px-3"><Keyboard size={18} /></button>
                </div>
                <label className="relative block">
                    <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('foods.search')} aria-label={t('foods.search')}
                        className="w-full rounded-xl border border-line bg-ink-2 py-3 pl-10 pr-10 outline-none focus:border-brand" />
                    {query && (
                        <button onClick={() => setQuery('')} aria-label={t('foods.clear')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-white/50 hover:text-white"><X size={16} /></button>
                    )}
                </label>
                <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label={t('foods.categories')}>
                    <button role="radio" aria-checked={category === null} onClick={() => setCategory(null)} className={`chip shrink-0 ${category === null ? 'chip-on' : ''}`}>{t('foods.all')}</button>
                    {FOOD_CATEGORIES.map(c => (
                        <button key={c} role="radio" aria-checked={category === c} onClick={() => setCategory(c === category ? null : c)}
                            className={`chip shrink-0 ${category === c ? 'chip-on' : ''}`}>
                            <span aria-hidden>{FOOD_EMOJI[c]}</span> {t(`foods.cat.${c}`)}
                        </button>
                    ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex min-w-0 items-center gap-2 text-sm text-white/60">
                        <span className="shrink-0">{t('foods.sortBy')}</span>
                        <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="min-w-0 max-w-[11rem] truncate rounded-lg border border-line bg-ink-2 px-2 py-1.5 text-white outline-none focus:border-brand">
                            {SORTS.map(s => <option key={s} value={s}>{t(`foods.sort.${s}`)}</option>)}
                        </select>
                    </label>
                    <div className="flex shrink-0 rounded-lg bg-ink-3 p-0.5 text-xs font-medium" role="radiogroup" aria-label={t('foods.amount')}>
                        <button role="radio" aria-checked={!per100} onClick={() => setPer100(false)} className={`rounded-md px-2.5 py-1.5 ${!per100 ? 'bg-ink-2 text-white shadow' : 'text-white/55'}`}>{t('foods.perPortion')}</button>
                        <button role="radio" aria-checked={per100} onClick={() => setPer100(true)} className={`rounded-md px-2.5 py-1.5 ${per100 ? 'bg-ink-2 text-white shadow' : 'text-white/55'}`}>100 g</button>
                    </div>
                </div>
            </Section>

            <Section>
                {hits.length > 0 ? (
                    <ul className="card divide-y divide-line">
                        {hits.map(hit => {
                            const f = hit.food;
                            const grams = per100 ? 100 : f.portion.grams;
                            const m = foodMacros(f, grams);
                            const from = [hit.brand, originText(hit)].filter(Boolean).join(' · ');
                            return (
                                <li key={f.id}>
                                    <button onClick={() => show(hit)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-ink-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-3 text-xl" aria-hidden>{hit.ref?.source === 'off' ? '🛒' : FOOD_EMOJI[f.category]}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-medium">{foodName(f)}</span>
                                            <span className="block truncate text-xs text-white/45">{per100 || portionLabel(f) === `${fmtNumber(f.portion.grams)} g` ? `${fmtNumber(grams)} g` : `${portionLabel(f)} · ${fmtNumber(f.portion.grams)} g`}{from && ` · ${from}`}</span>
                                            <span className="mt-1 flex gap-1.5 text-[11px] font-semibold tabular-nums">
                                                <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand-strong">{t('foods.p')} {fmtNumber(m.protein)} g</span>
                                                <span className="rounded bg-sky-400/15 px-1.5 py-0.5 text-sky-500">{t('foods.c')} {fmtNumber(m.carbs)} g</span>
                                                <span className="rounded bg-amber-300/20 px-1.5 py-0.5 text-amber-500">{t('foods.f')} {fmtNumber(m.fat)} g</span>
                                            </span>
                                        </span>
                                        <span className="shrink-0 text-right">
                                            <span className="block font-bold tabular-nums">{fmtNumber(m.kcal)}</span>
                                            <span className="block text-[11px] text-white/45">kcal</span>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                ) : searching === null ? (
                    <p className="card px-4 py-8 text-center text-sm text-white/50">{t('foods.none')}</p>
                ) : null}

                {searching && (
                    <p className="mt-3 flex items-center justify-center gap-2 text-sm text-white/55" role="status">
                        <Loader2 size={16} className="animate-spin" /> {t(searching === 'outside' ? 'foods.searchingOutside' : 'foods.searching')}
                    </p>
                )}
                {canAskOutside && (
                    <button onClick={() => void searchOutside(q)} className="btn-ghost mt-3 w-full"><Globe size={16} /> {t('foods.searchOutside')}</button>
                )}

                <div className="card mt-3 flex items-center gap-3 p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong"><PenLine size={20} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{t('foods.create.cta')}</span>
                        <span className="block text-sm text-white/55">{t('foods.create.ctaHint')}</span>
                    </span>
                    <button onClick={() => setCreating(true)} className="btn-primary shrink-0 px-3 py-2 text-sm"><Plus size={16} /> {t('foods.create.open')}</button>
                </div>
                <p className="mt-3 text-xs text-white/40">{t('foods.source')} {t('foods.sourceMore')}</p>
            </Section>

            <FoodSheet hit={open} onClose={() => show(null)} />
            <CreateFoodSheet open={creating} initialName={q} onClose={() => setCreating(false)} onCreated={hit => { setCreating(false); show(hit); }} />
            <Sheet open={typing} onClose={() => setTyping(false)} title={t('barcode.type')}>
                <form onSubmit={e => { e.preventDefault(); if (validBarcode(code.trim())) void find(code.trim()); }}>
                    <label className="mb-1 block text-sm text-white/60" htmlFor="barcode-number">{t('barcode.number')}</label>
                    <input id="barcode-number" autoFocus value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 14))} inputMode="numeric" placeholder="7501055300075"
                        className="mb-4 w-full rounded-xl border border-line bg-ink px-3 py-3 text-lg tabular-nums tracking-wider outline-none focus:border-brand" />
                    <button type="submit" disabled={!validBarcode(code)} className="btn-primary w-full"><Search size={18} /> {t('barcode.find')}</button>
                </form>
            </Sheet>
        </div>
    );
}
