import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { canvasBlob, ensureFonts, workoutStory, type CardBackground, type StoryStat } from '../lib/shareCards';
import { cardFooter } from '../lib/shareText';
import { ShareBar } from './ShareBar';
import { Sheet } from './ui';

// The workout just saved as a story image: streak and record big, with the
// app's name and "Download Fitness Life".
export interface WorkoutCard {
    title: string;
    streak?: { value: string; label: string };
    record?: { label: string; name: string; value: string };
    stats: StoryStat[];
}

type Background = 'gym' | 'plain';

export const WorkoutShareSheet = ({ card, open, onClose }: { card: WorkoutCard; open: boolean; onClose: () => void }) => {
    const [background, setBackground] = useState<Background>('gym');
    const [preview, setPreview] = useState<string | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        void ensureFonts().then(() => {
            if (cancelled) return;
            const bg: CardBackground = { kind: background };
            const canvas = workoutStory({ bg, eyebrow: t('session.saved'), ...card, footer: cardFooter() });
            canvasRef.current = canvas;
            setPreview(canvas.toDataURL('image/jpeg', 0.8));
        });
        return () => { cancelled = true; };
    }, [open, background, card]);

    const blob = async () => (canvasRef.current ? canvasBlob(canvasRef.current) : null);

    return (
        <Sheet open={open} onClose={onClose} title={t('session.shareTitle')}>
            <div className="flex gap-2" role="radiogroup" aria-label={t('wrapped.background')}>
                {(['gym', 'plain'] as const).map(b => (
                    <button key={b} role="radio" aria-checked={background === b} onClick={() => setBackground(b)}
                        className={`chip ${background === b ? 'chip-on' : 'hover:text-white'}`}>{t(`wrapped.bg.${b}`)}</button>
                ))}
            </div>
            <div className="mx-auto mt-3 aspect-[9/16] w-full max-w-[15rem] overflow-hidden rounded-3xl bg-ink-2 shadow-2xl shadow-black/50">
                {preview && <img src={preview} alt={card.title} className="h-full w-full object-cover" />}
            </div>
            <div className="mx-auto mt-4 w-full max-w-sm">
                <ShareBar getBlob={blob} story name="fitness-life-entreno.png" title={card.title} />
            </div>
            <p className="mt-2 text-center text-xs text-white/45">{t('wrapped.hint')}</p>
        </Sheet>
    );
};
