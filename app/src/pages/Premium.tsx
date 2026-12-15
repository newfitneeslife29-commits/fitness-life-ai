import { Bot, Camera, Check, ChevronLeft, ChevronRight, Mic, Minus, ShieldCheck, ShoppingCart, Sparkles, UtensilsCrossed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { toast } from '../components/feedback';
import { deviceStores } from '../components/GetTheApp';
import PremiumArt from '../components/PremiumArt';
import { PromoCard } from '../components/PromoCard';
import { CrownIcon } from '../components/PremiumIcons';
import { Section } from '../components/ui';
import { getLang, t } from '../i18n';
import { refreshUsage } from '../lib/ai';
import { fmtDate } from '../lib/format';
import { ANNUAL_SAVING, fallbackPlan, firstPlan, getOffer, LEGAL_URL, PREMIUM_AI_USES, premiumAvailable, refreshPremium, restorePremium, usePremiumActive, usePremiumPaid, type Offer, type PlanId } from '../lib/premium';
import { useStore } from '../store/store';

// Section anchors of public/legal.html in each language.
const LEGAL_ANCHORS = { es: ['terminos', 'privacidad'], en: ['terms', 'privacy'], pt: ['termos', 'privacidade'] } as const;

type Cell = boolean | string;
const ROWS: [string, Cell, Cell][] = [
    ['premium.row.training', true, true],
    ['premium.row.extras', true, true],
    ['premium.row.nutrition', true, true],
    ['premium.row.community', true, true],
    ['premium.row.habits', true, true],
    ['premium.row.trainer', false, true],
    ['premium.row.aiRoutines', false, true],
    ['premium.row.programs', false, true],
    ['premium.row.mealPlan', false, true],
    ['premium.row.coach', false, true],
    ['premium.row.estimate', false, true],
    ['premium.row.handsFree', false, true],
    ['premium.row.shopping', false, true],
    ['premium.row.fasting', false, true],
    ['premium.row.weekly', false, true],
];
const PLAN_IDS: PlanId[] = ['annual', 'monthly'];
// What Premium gets you, in plain words: what it is and what it does for you.
const BENEFITS = [
    { icon: Bot, key: 'trainer', to: '/entrenador', color: 'from-orange-500 to-orange-700' },
    { icon: UtensilsCrossed, key: 'meal', to: '/nutricion', color: 'from-orange-500 to-orange-700' },
    { icon: Camera, key: 'photo', to: '/nutricion', color: 'from-brand to-amber-500' },
    { icon: Sparkles, key: 'routines', to: '/entrenador', color: 'from-orange-500 to-orange-700' },
    { icon: Mic, key: 'hands', to: '/rutinas', color: 'from-orange-500 to-orange-700' },
    { icon: ShoppingCart, key: 'extras', to: '/nutricion', color: 'from-amber-500 to-orange-600' },
] as const;

const Benefits = ({ links }: { links: boolean }) => (
    <ul className="card divide-y divide-line overflow-hidden">
        {BENEFITS.map(({ icon: Icon, key, to, color }) => {
            const body = (
                <>
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-snow shadow-md ${color}`}><Icon size={21} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block font-semibold leading-snug">{t(`premium.b.${key}.t` as Parameters<typeof t>[0])}</span>
                        <span className="block text-[13px] leading-snug text-white/60">{t(`premium.b.${key}.d` as Parameters<typeof t>[0])}</span>
                    </span>
                    {links && <ChevronRight size={18} className="shrink-0 text-white/35" />}
                </>
            );
            return (
                <li key={key}>
                    {links ? <Link to={to} className="flex items-center gap-3 p-3.5 hover:bg-ink-3">{body}</Link> : <div className="flex items-center gap-3 p-3.5">{body}</div>}
                </li>
            );
        })}
    </ul>
);


const Mark = ({ value }: { value: Cell }) =>
    typeof value === 'string' ? <span className="font-semibold">{value}</span>
        : value ? <Check size={18} className="mx-auto text-good" aria-label={t('premium.included')} />
            : <Minus size={18} className="mx-auto text-white/30" aria-label={t('premium.notIncluded')} />;

export default function Premium() {
    const navigate = useNavigate();
    // Right after the plan was made (Onboarding): the trial, with a way out.
    const welcome = useSearchParams()[0].has('bienvenida');
    const premium = useStore(s => s.premium);
    const usage = useStore(s => s.aiUsage);
    const [offer, setOffer] = useState<Offer | null>(null);
    const [planId, setPlanId] = useState<PlanId>('annual');
    const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
    const available = premiumAvailable();
    // The web can't sell Premium (the stores do): it points to the apps instead.
    const appOnly = !available && !Capacitor.isNativePlatform();
    // Premium per the store, or per the AI server (bought on another device).
    const active = usePremiumActive();
    // Free promotion, not paid: no plans to buy (the paywall stays hidden),
    // only the promotion's message; whoever pays keeps their usual card.
    const paid = usePremiumPaid();
    const promoOnly = active && !paid;
    // Store prices once loaded; until then (or if a plan is missing there) the USD defaults.
    const plans = offer?.length ? offer : PLAN_IDS.map(fallbackPlan);
    const plan = plans.find(p => p.id === planId) ?? plans[0];
    const lang = getLang();
    const [termsAnchor, privacyAnchor] = LEGAL_ANCHORS[lang === 'es' || lang === 'pt' ? lang : 'en'];

    useEffect(() => {
        if (!available) return;
        getOffer().then(o => {
            setOffer(o);
            const first = firstPlan(o);
            if (first) setPlanId(first);
        }).catch(() => setOffer(null));
        refreshPremium().catch(() => {});
    }, [available]);

    const buy = async () => {
        // Stores not connected yet in this build: the plans are shown, buying comes later.
        if (!available) {
            toast(t('premium.soon'), 4500);
            return;
        }
        setBusy('buy');
        try {
            const current = (offer ?? (await getOffer())).find(p => p.id === plan.id);
            if (!current) throw new Error('no offer');
            if (await current.buy()) {
                toast(t('premium.welcome'), 3500);
                await refreshUsage().catch(() => {});
            }
        } catch {
            toast(t('premium.buyFailed'), 4000);
        } finally {
            setBusy(null);
        }
    };

    const restore = async () => {
        setBusy('restore');
        try {
            const status = await restorePremium();
            toast(status.active ? t('premium.restored') : t('premium.nothingToRestore'), 3500);
            if (status.active) await refreshUsage().catch(() => {});
        } catch {
            toast(t('premium.buyFailed'), 4000);
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="relative space-y-6 pb-4">
            <header className="absolute left-0 top-0 z-10 flex items-center gap-2 px-2 pt-4">
                <button onClick={() => navigate(-1)} aria-label={t('common.back')} className="rounded-lg p-2 text-white/60 hover:bg-ink-3 hover:text-white"><ChevronLeft size={22} /></button>
            </header>

            <Section>
                <div className="flex flex-col items-center pt-8 text-center">
                    <PremiumArt className="h-auto w-full max-w-[320px]" />
                    <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-tight">{welcome && !active ? t('premium.welcomeTitle') : 'Fitness Life Premium'}</h1>
                    <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-white/60">{welcome && !active ? t('premium.welcomeText') : t('premium.subtitle')}</p>
                </div>
            </Section>

            {promoOnly && <Section><PromoCard /></Section>}

            {active && !promoOnly && (
                <Section>
                    <div className="card border-brand/40 bg-brand-soft p-4">
                        <p className="flex items-center gap-2 font-semibold text-brand-strong"><CrownIcon size={20} /> {t('premium.active')}</p>
                        <p className="mt-1 text-sm text-white/70">
                            {premium?.expiresAt
                                ? t(premium.willRenew ? 'premium.renews' : 'premium.endsOn', { date: fmtDate(premium.expiresAt) })
                                : t('premium.noExpiry')}
                        </p>
                        {usage?.premium && <p className="mt-1 text-sm text-white/70">{t('premium.usage', { used: usage.used, limit: usage.limit })}</p>}
                        {premium?.manageUrl && (
                            <a href={premium.manageUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost mt-3 w-full">{t('premium.manage')}</a>
                        )}
                    </div>
                </Section>
            )}

            <Section title={active ? t('premium.b.titleActive') : t('premium.b.title')}>
                <Benefits links={active} />
            </Section>

            {!active && (
                <Section>
                    <>
                            <div role="radiogroup" aria-label={t('premium.plans')} className="space-y-2">
                                {plans.map(p => {
                                    const selected = p.id === plan.id;
                                    return (
                                        <button key={p.id} role="radio" aria-checked={selected} onClick={() => setPlanId(p.id)}
                                            className={`card flex w-full items-center gap-3 p-4 text-left transition-colors ${selected ? 'border-brand bg-brand-soft' : 'hover:bg-ink-3'}`}>
                                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-brand' : 'border-white/30'}`}>
                                                {selected && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-center gap-2 font-semibold">
                                                    {t(`premium.${p.id}`)}
                                                    {p.id === 'annual' && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-snow">{t('premium.save', { n: ANNUAL_SAVING })}</span>}
                                                </span>
                                                {p.trialDays && <span className="block text-sm font-semibold text-good">{t('premium.trialBadge', { n: p.trialDays })}</span>}
                                                {p.id === 'annual' && <span className="block text-sm text-white/60">{t('premium.equiv', { price: p.perMonth })}</span>}
                                            </span>
                                            <span className="shrink-0 text-right font-bold tabular-nums">
                                                {p.price}<span className="text-sm font-medium text-white/50"> / {t(p.id === 'annual' ? 'premium.year' : 'premium.month')}</span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            <p className="mb-3 mt-2 text-center text-sm text-white/50">{t('premium.cancelAnytime')}</p>
                            {appOnly ? (
                                <div className="card space-y-3 p-4 text-center">
                                    <p className="text-sm text-white/75">{t('premium.soon')}</p>
                                    <div className="flex flex-wrap justify-center gap-2">
                                        {deviceStores().map(({ id, url, label, icon: Icon }) => (
                                            <a key={id} href={url} target="_blank" rel="noopener noreferrer" className="btn-primary min-w-[9rem] flex-1">
                                                <Icon size={18} fill={id === 'android' ? 'currentColor' : 'none'} /> {label}
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <button className="btn-primary w-full py-4 text-base" disabled={busy !== null} onClick={buy}>
                                    <CrownIcon size={20} tone="current" /> {busy === 'buy' ? t('premium.buying') : plan.trialDays ? t('premium.startTrial', { n: plan.trialDays }) : t('premium.subscribe')}
                                </button>
                            )}
                            {plan.trialDays && !appOnly && (
                                <p className="mt-2 text-center text-xs text-white/55">
                                    {t('premium.trialTerms', { n: plan.trialDays, price: plan.price, period: t(plan.id === 'annual' ? 'premium.year' : 'premium.month'), store: Capacitor.getPlatform() === 'ios' ? 'App Store' : 'Google Play' })}
                                </p>
                            )}
                            <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-white/55">
                                <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-good" /> {t('premium.trust.cancel')}</span>
                                <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-good" /> {t('premium.trust.noAds')}</span>
                                <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-good" /> {t('premium.trust.free')}</span>
                            </p>
                            {welcome && <button className="btn-ghost mt-3 w-full" onClick={() => navigate('/', { replace: true })}>{t('premium.notNow')}</button>}
                    </>
                </Section>
            )}

            <Section>
                <table className="card w-full overflow-hidden text-sm">
                    <thead>
                        <tr className="border-b border-line text-xs text-white/50">
                            <th className="p-3 text-left font-medium"><span className="sr-only">{t('premium.feature')}</span></th>
                            <th className="w-20 p-3 font-medium">{t('premium.free')}</th>
                            <th className="w-24 p-3 font-semibold text-brand"><span className="inline-flex items-center gap-1"><CrownIcon size={14} /> Premium</span></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {ROWS.map(([key, free, paid]) => (
                            <tr key={key}>
                                <td className="p-3 text-white/85">{t(key as Parameters<typeof t>[0])}</td>
                                <td className="p-3 text-center"><Mark value={free} /></td>
                                <td className="p-3 text-center"><Mark value={paid} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="mt-2 text-xs text-white/40">{t('premium.why', { n: PREMIUM_AI_USES })}</p>
            </Section>

            <Section>
                {available && (
                    <button className="btn-ghost mb-4 w-full" disabled={busy !== null} onClick={restore}>
                        {busy === 'restore' ? t('premium.restoring') : t('premium.restore')}
                    </button>
                )}
                {!promoOnly && <p className="text-[11px] leading-relaxed text-white/40">{t(`premium.legal.${plan.id}`, { price: plan.price })}</p>}
                <p className="mt-2 flex gap-4 text-xs">
                    <a href={`${LEGAL_URL}#${termsAnchor}`} target="_blank" rel="noopener noreferrer" className="text-white/60 underline">{t('premium.terms')}</a>
                    <a href={`${LEGAL_URL}#${privacyAnchor}`} target="_blank" rel="noopener noreferrer" className="text-white/60 underline">{t('premium.privacy')}</a>
                </p>
            </Section>
        </div>
    );
}
