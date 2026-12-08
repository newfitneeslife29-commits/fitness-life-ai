import { Camera, ChevronLeft, ChevronRight, Crown, Droplets, ImageIcon, Lock, Pencil, Plus, RotateCcw, ScanBarcode, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { confirm, toast } from '../components/feedback';
import { AiUsageLine, ChatBubble as Bubble, PremiumLock, TrialLine, useAiErrorHandler, useAiTrial } from '../components/AiParts';
import { MealPlanSection } from '../components/MealPlan';
import { Recipes } from '../components/Recipes';
import { FastingCard } from '../components/Fasting';
import { WaterCard } from '../components/Water';
import { ReportAiButton } from '../components/ReportAi';
import { ProfileDetailsSheet } from '../components/ProfileForm';
import { HeroStat, PageHeader, Photo, Section, Sheet } from '../components/ui';
import { getLang, locale, t } from '../i18n';
import { aiAvailable, askCoach, estimateMeal, estimateMealPhoto, refreshUsage, type CoachContext, type MealEstimate } from '../lib/ai';
import { pickImage, resizeImage } from '../lib/image';
import { premiumAvailable, refreshPremium } from '../lib/premium';
import { fmtDate, fmtNumber, fmtWeight, parseDecimal } from '../lib/format';
import { FOOD_EMOJI, FOODS, foodMacros, foodName, getFood, portionLabel } from '../data/foods';
import { foodHero } from '../data/photos';
import { GLASS_ML, ageOf, autoTargets, bmiBand, bmiOf, healthyWeightRange, kcalFromMacros, mealsOn, onDay, sumMacros, waterTargetMl, type BmiBand } from '../lib/nutrition';
import { displayToKg } from '../lib/progression';
import { localDay } from '../lib/activity';
import { useNow } from '../lib/useNow';
import { actions, getState, useStore } from '../store/store';
import type { Macros, Meal, Unit } from '../store/types';
import { SourcesLink } from '../components/SourcesLink';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const dayLabel = (day: Date) => {
    const diff = Math.round((startOfDay(new Date()).getTime() - day.getTime()) / 86_400_000);
    if (diff === 0) return t('nutrition.today');
    if (diff === 1) return t('nutrition.yesterday');
    return fmtDate(day);
};

// ---------- Daily summary ----------

const KcalRing = ({ eaten, target }: { eaten: number; target: number }) => {
    const r = 46, c = 2 * Math.PI * r;
    const pct = target > 0 ? Math.min(eaten / target, 1) : 0;
    const over = target > 0 && eaten > target;
    return (
        <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx={54} cy={54} r={r} fill="none" className="stroke-ink-4" strokeWidth={10} />
                <circle cx={54} cy={54} r={r} fill="none" strokeWidth={10} strokeLinecap="round"
                    strokeDasharray={`${pct * c} ${c}`} className={`transition-[stroke-dasharray] duration-500 ${over ? 'stroke-red-400' : 'stroke-brand'}`} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold tabular-nums">{fmtNumber(Math.abs(target - eaten))}</span>
                <span className="text-[11px] text-white/50">{over ? t('nutrition.kcalOver') : t('nutrition.kcalLeft')}</span>
            </div>
        </div>
    );
};

const MacroBar = ({ label, eaten, target, color }: { label: string; eaten: number; target: number; color: string }) => (
    <div>
        <div className="mb-1 flex justify-between text-xs">
            <span className="font-medium text-white/80">{label}</span>
            <span className="tabular-nums text-white/50">{fmtNumber(eaten)} / {fmtNumber(target)} g</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-ink-4">
            <div className={`h-full rounded-full ${color} transition-[width] duration-500`} style={{ width: `${target > 0 ? Math.min((eaten / target) * 100, 100) : 0}%` }} />
        </div>
    </div>
);

const Summary = ({ totals, targets, onEdit }: { totals: Macros; targets: Macros; onEdit: () => void }) => (
    <div className="card bg-gradient-to-br from-orange-500/10 via-transparent to-transparent p-4">
        <div className="flex items-center gap-4">
            <KcalRing eaten={totals.kcal} target={targets.kcal} />
            <div className="min-w-0 flex-1 space-y-2.5">
                <MacroBar label={t('macro.protein')} eaten={totals.protein} target={targets.protein} color="bg-brand" />
                <MacroBar label={t('macro.carbs')} eaten={totals.carbs} target={targets.carbs} color="bg-sky-400" />
                <MacroBar label={t('macro.fat')} eaten={totals.fat} target={targets.fat} color="bg-amber-300" />
            </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
            <span className="tabular-nums text-white/60">{t('nutrition.eatenOf', { eaten: fmtNumber(totals.kcal), target: fmtNumber(targets.kcal) })}</span>
            <button onClick={onEdit} className="flex items-center gap-1 text-brand hover:text-brand-strong"><Pencil size={14} /> {t('nutrition.editTargets')}</button>
        </div>
    </div>
);

const WeightPrompt = () => {
    const unit = useStore(s => s.profile?.unit ?? 'kg');
    const [value, setValue] = useState('');
    const save = () => {
        const n = parseDecimal(value);
        if (!Number.isFinite(n) || n < 20 || n > 400) {
            toast(t('bw.invalid'));
            return;
        }
        actions.logBodyWeight(displayToKg(n, unit));
        toast(t('bw.saved'));
    };
    return (
        <div className="card p-4">
            <p className="font-semibold">{t('nutrition.needWeight')}</p>
            <p className="mb-3 text-sm text-white/55">{t('nutrition.needWeightHint')}</p>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); save(); }}>
                <input value={value} onChange={e => setValue(e.target.value)} inputMode="decimal" placeholder={t('bw.placeholder', { unit })} aria-label={t('bw.label')}
                    className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                <button className="btn-primary px-4 py-2" disabled={!value.trim()}>{t('common.save')}</button>
            </form>
        </div>
    );
};

// ---------- Targets ----------

const MacroInputs = ({ value, onChange }: { value: Record<keyof Macros, string>; onChange: (v: Record<keyof Macros, string>) => void }) => (
    <div className="grid grid-cols-2 gap-3">
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map(k => (
            <label key={k} className="block">
                <span className="label mb-1 block">{k === 'kcal' ? t('macro.kcal') : `${t(`macro.${k}`)} (g)`}</span>
                <input value={value[k]} onChange={e => onChange({ ...value, [k]: e.target.value })} inputMode="decimal"
                    className="w-full rounded-xl border border-line bg-ink px-3 py-2.5 tabular-nums outline-none focus:border-brand" />
            </label>
        ))}
    </div>
);

const toFields = (m?: Macros) => ({
    kcal: m ? String(m.kcal) : '', protein: m ? String(m.protein) : '', carbs: m ? String(m.carbs) : '', fat: m ? String(m.fat) : '',
});

// Empty macro fields count as 0; empty kcal is worked out from the macros.
const fromFields = (f: Record<keyof Macros, string>): Macros | null => {
    const num = (s: string) => (s.trim() ? parseDecimal(s) : 0);
    const m = { protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat) };
    const kcal = f.kcal.trim() ? parseDecimal(f.kcal) : kcalFromMacros(m);
    const all = [kcal, m.protein, m.carbs, m.fat];
    if (all.some(n => !Number.isFinite(n) || n < 0 || n > 20_000)) return null;
    return { kcal, ...m };
};

const TargetsSheet = ({ open, onClose, current, auto }: { open: boolean; onClose: () => void; current: Macros; auto: Macros | null }) => {
    const [fields, setFields] = useState(toFields(current));
    // Reset only when the sheet opens: `current` is recalculated on every render.
    useEffect(() => { if (open) setFields(toFields(current)); }, [open]);
    const save = () => {
        const m = fromFields(fields);
        if (!m || m.kcal <= 0) {
            toast(t('nutrition.invalidNumbers'));
            return;
        }
        actions.setNutritionTargets(m);
        onClose();
    };
    return (
        <Sheet open={open} onClose={onClose} title={t('nutrition.targets')}>
            <p className="mb-1 text-sm text-white/55">{t('nutrition.targetsHint')}</p>
            <SourcesLink topics={['calories', 'protein']} className="mb-4" />
            <MacroInputs value={fields} onChange={setFields} />
            <div className="mt-5 flex gap-2">
                {auto && (
                    <button className="btn-ghost flex-1" onClick={() => { actions.setNutritionTargets(null); onClose(); }}>
                        <RotateCcw size={16} /> {t('nutrition.useAuto')}
                    </button>
                )}
                <button className="btn-primary flex-1" onClick={save}>{t('common.save')}</button>
            </div>
        </Sheet>
    );
};

// ---------- Adding meals ----------

// The estimate as plain text, for a report.
const estimateText = (e: MealEstimate) =>
    [e.name, ...e.items.map(i => `- ${i.name}, ${i.grams} g: ${i.kcal} kcal, P ${i.protein} g, C ${i.carbs} g, G ${i.fat} g`), e.note].filter(Boolean).join('\n');

const EstimateView = ({ estimate, question }: { estimate: MealEstimate; question: string }) => {
    const total = sumMacros(estimate.items);
    return (
        <div className="card mt-4 p-4">
            <p className="font-semibold">{estimate.name}</p>
            <ul className="mt-2 divide-y divide-line text-sm">
                {estimate.items.map((item, i) => (
                    <li key={i} className="flex justify-between gap-3 py-2">
                        <span className="min-w-0 text-white/80">{item.name} <span className="text-white/40">· {fmtNumber(item.grams)} g</span></span>
                        <span className="shrink-0 tabular-nums text-white/60">{fmtNumber(item.kcal)} kcal</span>
                    </li>
                ))}
            </ul>
            <p className="mt-2 border-t border-line pt-2 text-sm font-semibold tabular-nums">
                {t('meal.macrosLine', { kcal: fmtNumber(total.kcal), p: fmtNumber(total.protein), c: fmtNumber(total.carbs), f: fmtNumber(total.fat) })}
            </p>
            {estimate.note && <p className="mt-2 text-xs text-white/50">{estimate.note}</p>}
            <ReportAiButton report={{ kind: 'meal', content: estimateText(estimate), question }} className="mt-2" />
        </div>
    );
};

// "Photo with AI" opens it on the AI tab, where the camera is the first button.
const AddMealSheet = ({ open, onClose, day }: { open: boolean; onClose: () => void; day: Date }) => {
    const ai = aiAvailable();
    // Free users try the photo and the description a few times a month.
    const photoTrial = useAiTrial('photo');
    const textTrial = useAiTrial('estimate');
    const premium = photoTrial.canUse || textTrial.canUse;
    const onAiError = useAiErrorHandler();
    const [mode, setMode] = useState<'ai' | 'manual'>(ai && premium ? 'ai' : 'manual');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [estimate, setEstimate] = useState<MealEstimate | null>(null);
    const [name, setName] = useState('');
    const [fields, setFields] = useState(toFields());
    const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);

    const setPhotoBlob = (blob: Blob | null) =>
        setPhoto(prev => {
            if (prev) URL.revokeObjectURL(prev.url);
            return blob ? { blob, url: URL.createObjectURL(blob) } : null;
        });

    useEffect(() => {
        if (!open) return;
        setMode(ai && premium ? 'ai' : 'manual');
        setText(''); setEstimate(null); setName(''); setFields(toFields()); setPhotoBlob(null);
    }, [open, ai, premium]);

    // The AI sees a 1024 px JPEG: enough to tell foods and portions apart, and light to send.
    const takePhoto = async (camera: boolean) => {
        const file = await pickImage({ camera });
        if (!file) return;
        try {
            setPhotoBlob(await resizeImage(file, 1024));
            setEstimate(null);
        } catch {
            toast(t('meal.photoFailed'));
        }
    };

    const runEstimate = async () => {
        setBusy(true);
        try {
            setEstimate(photo ? await estimateMealPhoto(getLang(), photo.blob, text.trim()) : await estimateMeal(getLang(), text.trim()));
        } catch (e) {
            onAiError(e);
        } finally {
            setBusy(false);
        }
    };

    const add = (meal: Omit<Meal, 'id' | 'date'>) => {
        actions.addMeal({ ...meal, date: onDay(day).toISOString() });
        toast(t('meal.added'));
        onClose();
    };

    const addEstimate = () => estimate && add({ name: estimate.name, source: 'ai', ...sumMacros(estimate.items) });

    const editEstimate = () => {
        if (!estimate) return;
        setName(estimate.name);
        setFields(toFields(sumMacros(estimate.items)));
        setMode('manual');
    };

    const addManual = () => {
        const m = fromFields(fields);
        if (!name.trim() || !m) {
            toast(t(name.trim() ? 'nutrition.invalidNumbers' : 'meal.nameRequired'));
            return;
        }
        add({ name, source: estimate ? 'ai' : 'manual', ...m });
    };

    return (
        <Sheet open={open} onClose={onClose} title={t('meal.add')}>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-ink p-1" role="tablist">
                {(['ai', 'manual'] as const).map(m => (
                    <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                        className={`rounded-lg py-2 text-sm font-medium ${mode === m ? 'bg-ink-3 text-white' : 'text-white/50'}`}>
                        {m === 'ai' ? <span className="inline-flex items-center gap-1.5">{t('meal.withAi')}{!premium && <Lock size={13} aria-hidden />}</span> : t('meal.manual')}
                    </button>
                ))}
            </div>

            {mode === 'ai' ? (
                ai && !premium ? (
                    <PremiumLock text={t('meal.aiLocked')} onOpen={onClose} />
                ) : ai ? (
                    <>
                        <TrialLine action={photo || !textTrial.canUse ? 'photo' : 'estimate'} className="mb-3" />
                        {photo ? (
                            <div className="relative mb-3 overflow-hidden rounded-2xl bg-ink">
                                <img src={photo.url} alt={t('meal.photoAlt')} className="max-h-56 w-full object-cover" />
                                <button onClick={() => { setPhotoBlob(null); setEstimate(null); }} aria-label={t('meal.removePhoto')}
                                    className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-snow"><X size={16} /></button>
                            </div>
                        ) : (
                            <>
                                <p className="mb-2 text-sm text-white/60">{t('meal.photoHint')}</p>
                                <div className="mb-4 grid grid-cols-2 gap-2">
                                    <button className="btn-primary py-3" onClick={() => takePhoto(true)}><Camera size={18} /> {t('meal.photo')}</button>
                                    <button className="btn-ghost py-3" onClick={() => takePhoto(false)}><ImageIcon size={18} /> {t('meal.gallery')}</button>
                                </div>
                            </>
                        )}
                        <label className="label mb-1 block" htmlFor="meal-text">{photo ? t('meal.photoNote') : t('meal.describe')}</label>
                        <textarea id="meal-text" value={text} onChange={e => { setText(e.target.value); setEstimate(null); }} rows={photo ? 2 : 3} maxLength={600}
                            placeholder={photo ? t('meal.photoNotePlaceholder') : t('meal.describePlaceholder')}
                            className="w-full resize-none rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                        {!estimate ? (
                            <button className="btn-primary mt-3 w-full" disabled={busy || (!photo && text.trim().length < 3)} onClick={runEstimate}>
                                <Sparkles size={18} /> {busy ? t('meal.estimating') : t('meal.estimate')}
                            </button>
                        ) : (
                            <>
                                <EstimateView estimate={estimate} question={photo ? `[${t('meal.photo')}] ${text.trim()}` : text.trim()} />
                                <div className="mt-3 flex gap-2">
                                    <button className="btn-ghost flex-1" onClick={editEstimate}><Pencil size={16} /> {t('common.edit')}</button>
                                    <button className="btn-primary flex-1" onClick={addEstimate}><Plus size={18} /> {t('meal.addThis')}</button>
                                </div>
                            </>
                        )}
                        <p className="mt-3 text-xs text-white/40">{t('meal.aiDisclaimer')}</p>
                        <div className="mt-1"><AiUsageLine /></div>
                    </>
                ) : (
                    <p className="card p-4 text-sm text-white/60">{t('ai.error.unavailable')}</p>
                )
            ) : (
                <>
                    <label className="label mb-1 block" htmlFor="meal-name">{t('meal.name')}</label>
                    <input id="meal-name" value={name} onChange={e => setName(e.target.value)} placeholder={t('meal.namePlaceholder')}
                        className="mb-4 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                    <MacroInputs value={fields} onChange={setFields} />
                    <p className="mt-2 text-xs text-white/40">{t('meal.kcalHint')}</p>
                    <button className="btn-primary mt-4 w-full" onClick={addManual}><Plus size={18} /> {t('meal.addThis')}</button>
                </>
            )}
        </Sheet>
    );
};

// ---------- AI coach chat ----------

const SUGGESTIONS = ['coach.s1', 'coach.s2', 'coach.s3'] as const;

// Unsent question, kept while the app is open (e.g. across a trip to the Premium page).
let draft = '';

const Coach = ({ context }: { context: CoachContext }) => {
    const chat = useStore(s => s.coachChat);
    const [input, setInputState] = useState(() => draft);
    const setInput = (text: string) => {
        draft = text;
        setInputState(text);
    };
    const [pending, setPending] = useState<string | null>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const ai = aiAvailable();
    // Free users get a few questions a month to try it.
    const { canUse: premium, trial } = useAiTrial('chat');
    const onAiError = useAiErrorHandler();

    useEffect(() => {
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    }, [chat.length, pending]);

    const send = async (raw: string) => {
        const question = raw.trim();
        if (!question || pending) return;
        setPending(question);
        setInput('');
        try {
            const history = [...getState().coachChat, { id: 'pending', role: 'user' as const, text: question, at: '' }];
            const answer = await askCoach(getLang(), context, history);
            actions.addChatMessage('user', question);
            actions.addChatMessage('assistant', answer);
        } catch (e) {
            setInput(question); // nothing is lost: the question goes back in the box
            onAiError(e);
        } finally {
            setPending(null);
        }
    };

    const clear = async () => {
        if (await confirm({ title: t('coach.clearTitle'), message: t('coach.clearMessage'), confirmLabel: t('coach.clear'), danger: true })) actions.clearChat();
    };

    return (
        <div className="card overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand"><Sparkles size={20} /></span>
                <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t('coach.title')}</p>
                    <p className="text-xs text-white/50">{t('coach.subtitle')}</p>
                </div>
                {chat.length > 0 && (
                    <button onClick={clear} aria-label={t('coach.clear')} className="rounded-full p-2 text-white/40 hover:bg-ink-3 hover:text-white"><Trash2 size={16} /></button>
                )}
            </div>

            <div ref={listRef} className="max-h-[26rem] space-y-3 overflow-y-auto p-4" aria-live="polite">
                <Bubble role="assistant" text={t('coach.welcome')} />
                {chat.map((m, i) => (
                    <Bubble key={m.id} role={m.role} text={m.text}
                        report={m.role === 'assistant' ? { kind: 'coach', content: m.text, question: chat[i - 1]?.role === 'user' ? chat[i - 1].text : '' } : undefined} />
                ))}
                {pending && (
                    <>
                        <Bubble role="user" text={pending} />
                        <div className="flex items-center gap-1.5 px-1 text-sm text-white/50" role="status">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" />{t('coach.thinking')}
                        </div>
                    </>
                )}
            </div>

            {ai && !premium ? (
                <div className="border-t border-line p-4"><PremiumLock text={trial ? t('ai.trialUsedOne') : t('ai.locked.text')} /></div>
            ) : ai ? (
                <>
                    <TrialLine action="chat" className="mx-4 mb-3" />
                    {chat.length === 0 && !pending && (
                        <div className="flex flex-wrap gap-2 px-4 pb-3">
                            {SUGGESTIONS.map(k => (
                                <button key={k} onClick={() => send(t(k))} className="chip text-left hover:text-white">{t(k)}</button>
                            ))}
                        </div>
                    )}
                    <form className="flex gap-2 border-t border-line p-3" onSubmit={e => { e.preventDefault(); void send(input); }}>
                        <input value={input} onChange={e => setInput(e.target.value)} placeholder={t('coach.placeholder')} aria-label={t('coach.placeholder')} maxLength={1000}
                            className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                        <button className="btn-primary px-3.5 py-2" disabled={!input.trim() || pending !== null} aria-label={t('coach.send')}><Send size={18} /></button>
                    </form>
                </>
            ) : (
                <p className="border-t border-line p-4 text-sm text-white/55">{t('ai.error.unavailable')}</p>
            )}
            {ai && <div className="px-4 pb-1"><AiUsageLine /></div>}
            <p className="px-4 pb-3 text-[11px] text-white/35">{t('coach.disclaimer')} <SourcesLink topics={['calories', 'protein', 'weight']} className="ml-1" /></p>
        </div>
    );
};

// ---------- Food table preview ----------

const PREVIEW = ['huevo', 'pechuga-pollo', 'salmon', 'arroz-blanco'];

// BMI with a scale from 15 to 40 and the healthy weight range for the height.
const BMI_BANDS: { band: BmiBand; from: number; color: string }[] = [
    { band: 'under', from: 15, color: 'bg-sky-400' },
    { band: 'normal', from: 18.5, color: 'bg-good' },
    { band: 'over', from: 25, color: 'bg-amber-400' },
    { band: 'obese', from: 30, color: 'bg-red-400' },
];
const BmiCard = ({ weightKg, heightCm, unit }: { weightKg: number; heightCm: number | undefined; unit: Unit }) => {
    const [edit, setEdit] = useState(false);
    if (!heightCm) {
        return (
            <div className="card flex items-center justify-between gap-3 p-4">
                <p className="text-sm text-white/65">{t('bmi.needHeight')}</p>
                <button className="btn-ghost shrink-0 px-3 py-2 text-sm" onClick={() => setEdit(true)}>{t('bmi.addHeight')}</button>
                <ProfileDetailsSheet open={edit} onClose={() => setEdit(false)} />
            </div>
        );
    }
    // Rounded first, so the band always matches the number shown.
    const bmi = Math.round(bmiOf(weightKg, heightCm) * 10) / 10;
    const band = bmiBand(bmi);
    const range = healthyWeightRange(heightCm);
    const pos = Math.max(0, Math.min(100, ((bmi - 15) / 25) * 100));
    return (
        <div className="card p-4">
            <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-bold tabular-nums" aria-label={`${t('bmi.title')}: ${bmi.toFixed(1)}`}>{bmi.toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</p>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold text-ink ${BMI_BANDS.find(b => b.band === band)!.color}`}>{t(`bmi.${band}`)}</span>
            </div>
            <div className="relative mt-3">
                <div className="flex h-2.5 overflow-hidden rounded-full">
                    {BMI_BANDS.map((b, i) => {
                        const to = BMI_BANDS[i + 1]?.from ?? 40;
                        return <span key={b.band} className={`${b.color} opacity-80`} style={{ width: `${((to - b.from) / 25) * 100}%` }} />;
                    })}
                </div>
                <span className="absolute -top-1 w-1.5 -translate-x-1/2 rounded-full bg-white shadow ring-2 ring-ink" style={{ left: `${pos}%`, height: '1.1rem' }} aria-hidden />
            </div>
            <div className="relative mt-1 h-3 text-[10px] tabular-nums text-white/40" aria-hidden>
                {[15, 18.5, 25, 30, 40].map((v, i, all) => (
                    <span key={v} className={`absolute ${i === 0 ? '' : i === all.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${((v - 15) / 25) * 100}%` }}>{v.toLocaleString(locale())}</span>
                ))}
            </div>
            <p className="mt-3 text-sm text-white/75">{t('bmi.range', { height: heightCm, min: fmtWeight(range.minKg, unit), max: fmtWeight(range.maxKg, unit) })}</p>
            <p className="mt-2 text-xs text-white/45">{t('bmi.note')}</p>
        </div>
    );
};

const FoodTablePreview = () => (
    <Link to="/nutricion/alimentos" className="card block overflow-hidden hover:bg-ink-3">
        <ul className="divide-y divide-line">
            {PREVIEW.map(id => {
                const f = getFood(id)!;
                const m = foodMacros(f, f.portion.grams);
                return (
                    <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="text-lg" aria-hidden>{FOOD_EMOJI[f.category]}</span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{foodName(f)}</span>
                            <span className="block truncate text-[11px] text-white/45">{portionLabel(f)}</span>
                        </span>
                        <span className="shrink-0 text-right text-xs tabular-nums text-white/60">
                            <b className="text-brand-strong">{t('foods.p')} {fmtNumber(m.protein)} g</b> · {t('foods.c')} {fmtNumber(m.carbs)} g
                        </span>
                    </li>
                );
            })}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-line bg-brand-soft px-4 py-3">
            <span className="min-w-0">
                <span className="block font-semibold text-brand-strong">{t('foods.cta', { n: FOODS.length })}</span>
                <span className="block text-xs text-white/55">{t('foods.ctaHint')}</span>
            </span>
            <ChevronRight className="shrink-0 text-brand" />
        </div>
    </Link>
);

// ---------- Page ----------

// A big round shortcut above the day's meals.
const QuickAction = ({ label, icon, color, onClick, to, premium }: { label: string; icon: ReactNode; color: string; onClick?: () => void; to?: string; premium?: boolean }) => {
    const inner = (
        <>
            <span className={`relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-snow shadow-md ${color}`}>
                {icon}
                {premium && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-300 text-neutral-900 ring-2 ring-ink"><Crown size={11} /></span>}
            </span>
            <span className="text-center text-[11px] font-semibold leading-tight text-white/75">{label}</span>
        </>
    );
    const cls = 'flex flex-col items-center gap-1.5 rounded-2xl py-1 active:scale-[0.96] transition';
    return to ? <Link to={to} className={cls}>{inner}</Link> : <button onClick={onClick} className={cls}>{inner}</button>;
};

export default function Nutrition() {
    const profile = useStore(s => s.profile)!;
    const meals = useStore(s => s.meals);
    const custom = useStore(s => s.nutritionTargets);
    const weightKg = useStore(s => s.bodyWeights[0]?.weightKg ?? null);
    const sessions = useStore(s => s.sessions);
    const [day, setDay] = useState(() => startOfDay(new Date()));
    // Showing today when the date changes (left open overnight): follow to the new today.
    const now = useNow(true, 60_000);
    const [shownToday, setShownToday] = useState(() => startOfDay(new Date()).getTime());
    useEffect(() => {
        const today = startOfDay(new Date(now)).getTime();
        if (today === shownToday) return;
        if (day.getTime() === shownToday) setDay(new Date(today));
        setShownToday(today);
    }, [now]);
    const [editTargets, setEditTargets] = useState(false);
    const [adding, setAdding] = useState(false);
    // Free users can try the photo a few times a month.
    const photoTry = useAiTrial('photo').canUse;
    const navigate = useNavigate();

    // Whether this user has Premium (store and server) and how many AI uses are left.
    useEffect(() => {
        if (aiAvailable()) refreshUsage().catch(() => {});
        if (premiumAvailable()) refreshPremium().catch(() => {});
    }, []);

    const auto = weightKg ? autoTargets(profile, weightKg) : null;
    const targets = custom ?? auto;
    const dayMeals = useMemo(() => mealsOn(meals, day), [meals, day]);
    const totals = useMemo(() => sumMacros(dayMeals), [dayMeals]);
    const isToday = day.getTime() === startOfDay(new Date()).getTime();

    const waterDrunk = useStore(s => s.water?.[localDay(day)] ?? 0);
    const trainedOn = (d: Date) => sessions.some(s => new Date(s.startedAt).toDateString() === d.toDateString());
    const waterTarget = waterTargetMl(profile, weightKg, { trained: trainedOn(day), proteinG: targets?.protein });
    const waterWhy = [
        weightKg ? t('water.whyWeight', { kg: fmtNumber(weightKg) }) : t('water.whyDefault'),
        ...(trainedOn(day) ? [t('water.whyTrained')] : []),
        ...(profile.activity === 'alto' ? [t('water.whyActive')] : []),
        ...(weightKg && targets && targets.protein / weightKg >= 1.8 ? [t('water.whyProtein')] : []),
    ].join(' ');

    const today = new Date();
    const context: CoachContext = {
        goal: profile.goal,
        weightKg,
        targets,
        today: sumMacros(mealsOn(meals, today)),
        trainedToday: sessions.some(s => new Date(s.startedAt).toDateString() === today.toDateString()),
        sex: profile.sex,
        age: profile.birthYear ? ageOf(profile.birthYear) : undefined,
        heightCm: profile.heightCm,
        activity: profile.activity,
        targetWeightKg: profile.weightGoal?.targetKg,
    };

    return (
        <div className="space-y-6 pb-4">
            <PageHeader tone="emerald" photo={foodHero()} title={t('nav.nutrition')} subtitle={t('nutrition.subtitle')}>
                <div className="grid grid-cols-3 gap-2">
                    <HeroStat value={targets ? fmtNumber(Math.max(0, targets.kcal - totals.kcal)) : fmtNumber(totals.kcal)} label={targets ? t('nutrition.heroLeft') : t('nutrition.heroEaten')} />
                    <HeroStat value={`${fmtNumber(totals.protein)} g`} label={t('macro.protein')} />
                    <HeroStat value={`${((waterDrunk) / 1000).toLocaleString(locale(), { maximumFractionDigits: 2 })} L`} label={t('water.title')} />
                </div>
            </PageHeader>

            <Section>
                <div className="mb-3 flex items-center justify-between">
                    <button onClick={() => setDay(d => addDays(d, -1))} aria-label={t('nutrition.prevDay')} className="rounded-full p-2 text-white/60 hover:bg-ink-3 hover:text-white"><ChevronLeft size={20} /></button>
                    <p className="font-semibold">{dayLabel(day)}</p>
                    <button onClick={() => setDay(d => addDays(d, 1))} disabled={isToday} aria-label={t('nutrition.nextDay')} className="rounded-full p-2 text-white/60 hover:bg-ink-3 hover:text-white disabled:opacity-30"><ChevronRight size={20} /></button>
                </div>
                {targets ? <Summary totals={totals} targets={targets} onEdit={() => setEditTargets(true)} /> : <WeightPrompt />}
                <div className="mt-2 flex justify-end"><SourcesLink topics={['calories', 'protein']} /></div>
                <div className="mt-3 grid grid-cols-4 gap-2">
                    <QuickAction label={t('nutrition.qa.photo')} icon={<Camera size={20} />} color="from-brand to-amber-500 shadow-brand/30" premium={!photoTry}
                        onClick={() => (photoTry ? setAdding(true) : navigate('/premium'))} />
                    <QuickAction label={t('nutrition.qa.add')} icon={<Plus size={20} />} color="from-orange-500 to-orange-600 shadow-orange-500/30" onClick={() => setAdding(true)} />
                    <QuickAction label={t('nutrition.qa.scan')} icon={<ScanBarcode size={20} />} color="from-orange-500 to-orange-600 shadow-orange-500/30" to="/nutricion/alimentos?escanear=1" />
                    <QuickAction label={t('nutrition.qa.water')} icon={<Droplets size={20} />} color="from-orange-500 to-orange-600 shadow-orange-500/30"
                        onClick={() => { actions.addWater(localDay(day), GLASS_ML); toast(t('nutrition.qa.waterDone')); }} />
                </div>
            </Section>

            <Section title={t('nutrition.meals')} action={<span className="text-xs tabular-nums text-white/45">{fmtNumber(totals.kcal)} kcal</span>}>
                {dayMeals.length > 0 ? (
                    <ul className="card divide-y divide-line">
                        {dayMeals.map(m => (
                            <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <p className="flex items-center gap-1.5 truncate font-medium">
                                        {m.source === 'ai' && <Sparkles size={13} className="shrink-0 text-brand" aria-label={t('meal.fromAi')} />}
                                        <span className="truncate">{m.name}</span>
                                    </p>
                                    <p className="text-xs tabular-nums text-white/50">{t('meal.macrosShort', { p: fmtNumber(m.protein), c: fmtNumber(m.carbs), f: fmtNumber(m.fat) })}</p>
                                </div>
                                <span className="shrink-0 text-sm font-semibold tabular-nums">{fmtNumber(m.kcal)} kcal</span>
                                <button onClick={() => actions.deleteMeal(m.id)} aria-label={t('meal.delete', { name: m.name })} className="rounded p-1 text-white/35 hover:text-red-400"><Trash2 size={15} /></button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="card px-4 py-6 text-center text-sm text-white/50">{t('nutrition.noMeals')}</p>
                )}
                <button className="btn-primary mt-2 w-full" onClick={() => setAdding(true)}><Plus size={18} /> {t('meal.add')}</button>
            </Section>

            <Section title={t('water.title')} action={<SourcesLink topics={['water']} />}>
                <WaterCard day={day} targetMl={waterTarget} why={waterWhy} />
            </Section>

            <Section title={t('freePlans.title')} action={<SourcesLink topics={['calories', 'food']} />}>
                <Link to="/nutricion/planes" className="card relative flex min-h-[7.5rem] items-end overflow-hidden p-4 text-snow active:scale-[0.99]">
                    <Photo photo={{ src: './food/plato-7.webp', position: '50% 50%' }} />
                    <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-orange-800/90 via-orange-700/60 to-transparent" />
                    <span className="relative min-w-0 flex-1">
                        <span className="mb-1 inline-block rounded-full bg-snow/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">{t('mom.free')}</span>
                        <span className="block text-lg font-bold">{t('freePlans.card')}</span>
                        <span className="block text-sm text-snow/85">{t('freePlans.cardHint')}</span>
                    </span>
                    <ChevronRight className="relative shrink-0" />
                </Link>
            </Section>

            <Section title={t('mealPlan.section')} action={<SourcesLink topics={['calories', 'protein']} />}>
                <MealPlanSection context={context} />
            </Section>

            <Section title={t('fasting.title')} action={<SourcesLink topics={['fasting']} />}>
                <FastingCard />
            </Section>

            {weightKg && (
                <Section title={t('bmi.title')} action={<SourcesLink topics={['bmi']} />}>
                    <BmiCard weightKg={weightKg} heightCm={profile.heightCm} unit={profile.unit} />
                </Section>
            )}

            <Section title={t('recipes.title')}>
                <Recipes day={day} />
            </Section>

            <Section title={t('foods.title')} action={<SourcesLink topics={['food']} />}>
                <FoodTablePreview />
                <Link to="/nutricion/alimentos?escanear=1" className="btn-ghost mt-2 w-full"><ScanBarcode size={18} /> {t('barcode.scan')}</Link>
            </Section>

            <Section title={t('coach.section')}>
                <Coach context={context} />
                {!weightKg && !custom && <p className="mt-2 text-xs text-white/45">{t('coach.weightTip')} <Link to="/progreso" className="text-brand underline">{t('nav.progress')}</Link></p>}
            </Section>

            {targets && <TargetsSheet open={editTargets} onClose={() => setEditTargets(false)} current={targets} auto={auto} />}
            <AddMealSheet open={adding} onClose={() => setAdding(false)} day={day} />
        </div>
    );
}
