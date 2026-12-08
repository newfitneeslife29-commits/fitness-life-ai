import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { locale, t } from '../i18n';
import { challengeDef, challengeName } from '../lib/challenges';
import { canvasBlob, challengeStory, ensureFonts, type CardBackground } from '../lib/shareCards';
import { cardFooter } from '../lib/shareText';
import { useStore } from '../store/store';
import { ShareBar } from './ShareBar';
import { Sheet } from './ui';

// "I joined the 21-day challenge of Fitness Life": a story card offered right
// after joining the campaign challenge (and from its card on the home screen).

let openId: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
export const openChallengeShare = (id: string) => { openId = id; emit(); };
const close = () => { openId = null; emit(); };
export const useChallengeShareOpen = () => useOpenId() !== null;
const useOpenId = () => useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => openId);

type Background = 'gym' | 'plain';

export const ChallengeShareSheet = () => {
    const id = useOpenId();
    const joined = useStore(s => (id ? s.challenges?.find(c => c.id === id) : undefined));
    const [background, setBackground] = useState<Background>('plain');
    const [preview, setPreview] = useState<string | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const def = id ? challengeDef(id) : undefined;

    useEffect(() => {
        if (!def) return;
        let cancelled = false;
        void ensureFonts().then(() => {
            if (cancelled) return;
            const days = def.length ?? 30;
            // "Starts January 1 · 15 of 21 days" (or just the goal once it's running).
            const start = def.season ? new Date(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0), def.season.start[0] - 1, def.season.start[1]) : null;
            const goal = t('challengeShare.goal', { target: def.target, days });
            const detail = start && start > new Date()
                ? `${t('challenges.startsOn', { date: start.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })} · ${goal}`
                : goal;
            const bg: CardBackground = { kind: background };
            const canvas = challengeStory({
                bg, eyebrow: t('featured.eyebrow'), title: t('challengeShare.title', { days }), detail, emoji: def.emoji, days, footer: cardFooter(),
            });
            canvasRef.current = canvas;
            setPreview(canvas.toDataURL('image/jpeg', 0.8));
        });
        return () => { cancelled = true; };
    }, [def, background, joined?.joinedAt]);

    const blob = async () => (canvasRef.current ? canvasBlob(canvasRef.current) : null);
    const name = id ? challengeName(id) : '';

    return (
        <Sheet open={!!def} onClose={close} title={t('challengeShare.sheet')}>
            <div className="flex gap-2" role="radiogroup" aria-label={t('wrapped.background')}>
                {(['plain', 'gym'] as const).map(b => (
                    <button key={b} role="radio" aria-checked={background === b} onClick={() => setBackground(b)}
                        className={`chip ${background === b ? 'chip-on' : 'hover:text-white'}`}>{t(`wrapped.bg.${b}`)}</button>
                ))}
            </div>
            <div className="mx-auto mt-3 aspect-[9/16] w-full max-w-[15rem] overflow-hidden rounded-3xl bg-ink-2 shadow-2xl shadow-black/50">
                {preview && <img src={preview} alt={t('badge.previewAlt', { name })} className="h-full w-full object-cover" />}
            </div>
            <div className="mx-auto mt-4 w-full max-w-sm">
                <ShareBar getBlob={blob} story name={`fitness-life-${id ?? 'reto'}.png`} title={t('challengeShare.title', { days: def?.length ?? 30 })} />
            </div>
            <p className="mt-2 text-center text-xs text-white/45">{t('wrapped.hint')}</p>
        </Sheet>
    );
};
