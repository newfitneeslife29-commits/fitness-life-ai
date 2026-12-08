import { useEffect, useState } from 'react';
import { exercisePhotos, getExercise } from '../data/exercises';
import { gifFor } from '../data/library';
import { exerciseMotion } from '../data/motion';
import { t } from '../i18n';

// The animated demo when the exercise has one; otherwise start and end
// position photos alternating like a slow animation, so the movement is
// obvious at a glance. Lists use still thumbnails (`animate` off) to keep
// scrolling light. Exercises without a video can also show a small
// ExerciseDB animation, at its own size (it is never scaled up).
export const ExerciseDemo = ({ id, name, variant = 'full', animate = variant === 'full' }: { id: string; name: string; variant?: 'full' | 'thumb'; animate?: boolean }) => {
    const photos = exercisePhotos(id);
    const video = exerciseMotion(id);
    const [frame, setFrame] = useState(0);
    const [failed, setFailed] = useState(false);
    const ex = getExercise(id);
    const gif = !video && variant === 'full' && ex ? gifFor(ex) : null;
    const [showGif, setShowGif] = useState(false);

    useEffect(() => {
        if (!animate || video || showGif) return;
        const timer = window.setInterval(() => setFrame(f => 1 - f), variant === 'thumb' ? 1400 : 1100);
        return () => window.clearInterval(timer);
    }, [variant, animate, video, showGif]);

    const thumb = variant === 'thumb';
    if (video) {
        return (
            <div role="img" aria-label={t('demo.alt', { name })}
                className={`relative shrink-0 overflow-hidden bg-snow ${thumb ? 'h-14 w-14 rounded-xl' : 'aspect-[3/2] w-full rounded-2xl'}`}>
                {animate || !photos
                    ? <video src={video} poster={photos?.[1]} autoPlay={animate} loop muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-contain" />
                    : <img src={photos[1]} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
            </div>
        );
    }
    if (gif && (showGif || !photos || failed)) {
        return (
            <div>
                <div role="img" aria-label={t('demo.alt', { name })} className="relative flex aspect-[3/2] w-full items-center justify-center overflow-hidden rounded-2xl bg-white">
                    <img src={gif} alt="" decoding="async" className="max-h-full max-w-full" />
                    {photos && !failed && (
                        <button onClick={() => setShowGif(false)} className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-snow">{t('demo.photos')}</button>
                    )}
                </div>
                <p className="mt-1 text-right text-[11px] text-white/35">{t('demo.gifCredit')}</p>
            </div>
        );
    }
    if (!photos || failed) return null;
    const shown = animate ? photos : [photos[0]];
    return (
        <div
            role="img"
            aria-label={t('demo.alt', { name })}
            className={`relative shrink-0 overflow-hidden bg-snow ${thumb ? 'h-14 w-14 rounded-xl' : 'aspect-[3/2] w-full rounded-2xl'}`}
        >
            {shown.map((src, i) => (
                <img
                    key={src}
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={() => setFailed(true)}
                    className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${frame === i ? 'opacity-100' : 'opacity-0'}`}
                />
            ))}
            {!thumb && (
                <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-snow">
                    {frame === 0 ? t('demo.start') : t('demo.end')}
                </span>
            )}
            {gif && (
                <button onClick={() => setShowGif(true)} className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-snow">{t('demo.gif')}</button>
            )}
        </div>
    );
};
