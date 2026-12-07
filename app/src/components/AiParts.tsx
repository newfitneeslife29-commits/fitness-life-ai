import { Crown, Gift, Lock } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { t } from '../i18n';
import { AiError, type AiReport } from '../lib/ai';
import { fallbackPlan, FREE_TRIALS, usePremiumActive, type AiTrialAction } from '../lib/premium';
import { useStore } from '../store/store';
import { toast } from './feedback';
import { ReportAiButton } from './ReportAi';

// Pieces shared by the AI screens: the nutrition coach and the personal trainer.

const aiErrorText = (e: unknown) => t(`ai.error.${e instanceof AiError ? e.code : 'failed'}`);

// AI is Premium-only: explain and open the Premium page.
export const useAiErrorHandler = () => {
    const navigate = useNavigate();
    return (e: unknown) => {
        toast(aiErrorText(e), 4000, true);
        if (e instanceof AiError && e.code === 'upgrade') navigate('/premium');
    };
};

// "Premium: 297 of 300 AI uses left this month"
export const AiUsageLine = () => {
    const usage = useStore(s => s.aiUsage);
    if (!usage?.premium) return null;
    const left = Math.max(usage.limit - usage.used, 0);
    return <p className="text-xs text-white/50">{t('ai.usage.premium', { left, limit: usage.limit })}</p>;
};

// Free users try each AI feature a few times a month (counted by the server)
// before the paywall. Before the server answers, the trial is assumed there;
// a server without per-feature trials only has the trainer's.
export const useAiTrial = (action: AiTrialAction) => {
    const premium = usePremiumActive();
    const usage = useStore(s => s.aiUsage);
    const trial = usage?.trials?.[action] ?? (action === 'trainer' ? usage?.trial : undefined) ?? (usage ? null : { used: 0, limit: FREE_TRIALS[action] });
    const left = trial ? Math.max(0, trial.limit - trial.used) : 0;
    return { premium, trial, left, canUse: premium || left > 0 };
};

// "Free try: N of M left this month", for free users.
export const TrialLine = ({ action, className = '' }: { action: AiTrialAction; className?: string }) => {
    const { premium, trial, left } = useAiTrial(action);
    if (premium || !trial) return null;
    return (
        <div className={`flex items-center gap-2 rounded-xl bg-good/10 px-3 py-2 text-xs font-medium text-white/80 ring-1 ring-inset ring-good/25 ${className}`}>
            <Gift size={15} className="shrink-0 text-good" />
            <span className="min-w-0 flex-1">{t('ai.trialLeft', { n: left, limit: trial.limit })}</span>
            <Link to="/premium" className="shrink-0 font-bold text-brand">Premium</Link>
        </div>
    );
};

// What free users see where the AI would be: what it does and how to get it.
export const PremiumLock = ({ text, onOpen }: { text: string; onOpen?: () => void }) => (
    <div className="rounded-2xl border border-brand/30 bg-brand-soft p-4 text-center">
        <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-brand text-snow"><Lock size={18} /></span>
        <p className="text-sm text-white/80">{text}</p>
        <Link to="/premium" onClick={onOpen} className="btn-primary mt-3 w-full"><Crown size={18} /> {t('ai.locked.cta')}</Link>
        <p className="mt-2 text-xs text-white/55">{t('ai.locked.from', { monthly: fallbackPlan('monthly').price, annual: fallbackPlan('annual').price })}</p>
    </div>
);

// Answers from the AI can be reported (not the fixed welcome message).
export const ChatBubble = ({ role, text, report }: { role: 'user' | 'assistant'; text: string; report?: AiReport }) => (
    <div className={`flex flex-col ${role === 'user' ? 'items-end' : 'items-start'}`}>
        <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${role === 'user' ? 'rounded-br-md bg-brand text-ink' : 'rounded-bl-md bg-ink-3 text-white/90'}`}>
            {text}
        </p>
        {report && <ReportAiButton report={report} className="ml-1 mt-1" />}
    </div>
);
