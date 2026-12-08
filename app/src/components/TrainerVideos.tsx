import { ChevronRight, Trash2, Upload, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { exerciseName } from '../data/exercises';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { canUploadDemos, deleteExerciseVideo, DEMO_MAX_BYTES, DEMO_MAX_SECONDS, fetchExerciseVideos, fetchMyExerciseVideos, uploadExerciseVideo, videoSeconds, type ExerciseVideo } from '../lib/exerciseVideos';
import { Avatar } from './Avatar';
import { confirm, toast } from './feedback';

// On an exercise's page, next to the photos: the demo videos trainers
// uploaded (one per trainer; pick whose to watch), and for an approved
// trainer, the button to upload or replace their own.
export const TrainerVideos = ({ exerciseId }: { exerciseId: string }) => {
    const [videos, setVideos] = useState<ExerciseVideo[]>([]);
    const [selected, setSelected] = useState(0);
    const [trainer, setTrainer] = useState(false);
    const [myId, setMyId] = useState<string | null>(null);
    const [busy, setBusy] = useState<null | 'upload' | 'save'>(null);
    const input = useRef<HTMLInputElement>(null);

    const load = () => fetchExerciseVideos(exerciseId).then(v => { setVideos(v); setSelected(0); }).catch(() => setVideos([]));
    useEffect(() => {
        void load();
        void canUploadDemos().then(async ok => {
            setTrainer(ok);
            if (ok) {
                const { getSupabase } = await import('../lib/supabase');
                setMyId((await (await getSupabase()).auth.getSession()).data.session?.user.id ?? null);
            }
        }).catch(() => {});
    }, [exerciseId]);

    const mine = videos.find(v => v.trainerId === myId);
    const shown = videos[selected];

    const pick = async (file: File) => {
        if (file.size > DEMO_MAX_BYTES) return toast(t('trainerVideo.tooBig'), 4000);
        // A length this phone can't read (e.g. an iPhone clip on some Android
        // phones) doesn't stop the upload: the size limit still applies.
        const seconds = await videoSeconds(file);
        if (Number.isFinite(seconds) && seconds > DEMO_MAX_SECONDS + 0.5) return toast(t('trainerVideo.tooLong', { s: DEMO_MAX_SECONDS }), 4000);
        try {
            await uploadExerciseVideo(exerciseId, file, setBusy);
            toast(t('trainerVideo.uploaded'), 3000);
            await load();
        } catch {
            toast(t('trainerVideo.failed'), 4000);
        } finally {
            setBusy(null);
        }
    };

    const remove = async () => {
        if (!(await confirm({ title: t('trainerVideo.removeTitle'), confirmLabel: t('common.delete'), danger: true }))) return;
        try {
            await deleteExerciseVideo(exerciseId);
            await load();
        } catch {
            toast(t('trainerVideo.failed'), 4000);
        }
    };

    if (!videos.length && !trainer) return null;
    return (
        <div className="mt-3 space-y-2">
            {shown && (
                <div className="card overflow-hidden">
                    <video key={shown.url} src={shown.url} controls playsInline preload="metadata" aria-label={t('trainerVideo.alt', { name: shown.name })}
                        className="aspect-video w-full bg-black object-contain" />
                    <div className="flex items-center gap-3 p-3">
                        <Avatar src={shown.avatarUrl} name={shown.name} size={36} />
                        <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold uppercase tracking-wider text-brand">{t('trainerVideo.by')}</span>
                            <span className="block truncate font-semibold">{shown.name}{shown.specialty ? <span className="font-normal text-white/50"> · {shown.specialty}</span> : null}</span>
                        </span>
                    </div>
                    {videos.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto px-3 pb-3">
                            {videos.map((v, i) => (
                                <button key={v.id} onClick={() => setSelected(i)} className={`chip shrink-0 ${i === selected ? 'chip-on' : ''}`}>{v.name}</button>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {trainer && (
                <div className="flex gap-2">
                    <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" aria-label={t('trainerVideo.upload')}
                        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f); }} />
                    <button onClick={() => input.current?.click()} disabled={!!busy} className="btn-ghost flex-1">
                        {busy ? <><Upload size={18} className="animate-pulse" /> {t(busy === 'upload' ? 'trainerVideo.uploading' : 'trainerVideo.saving')}</>
                            : <><Video size={18} /> {mine ? t('trainerVideo.replace') : t('trainerVideo.upload')}</>}
                    </button>
                    {mine && !busy && (
                        <button onClick={() => void remove()} aria-label={t('trainerVideo.remove')} className="btn-danger px-4"><Trash2 size={18} /></button>
                    )}
                </div>
            )}
            {trainer && !mine && !busy && <p className="text-xs text-white/45">{t('trainerVideo.hint', { s: DEMO_MAX_SECONDS })}</p>}
        </div>
    );
};

// In the trainer panel: the exercises with my video, and how to add more.
export const MyExerciseVideos = () => {
    const [list, setList] = useState<{ exerciseId: string; hidden: boolean }[] | null>(null);
    useEffect(() => { void fetchMyExerciseVideos().then(setList).catch(() => setList([])); }, []);
    return (
        <div className="space-y-2">
            <p className="text-sm text-white/60">{t('trainerVideo.panelHint')}</p>
            {list && list.length > 0 && (
                <div className="card divide-y divide-line">
                    {list.map(v => (
                        <Link key={v.exerciseId} to={`/ejercicios/${v.exerciseId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-3">
                            <Video size={18} className="shrink-0 text-brand" />
                            <span className="min-w-0 flex-1 truncate">{exerciseName(v.exerciseId)}</span>
                            {v.hidden && <span className="text-xs text-amber-300">{t('trainerVideo.hidden')}</span>}
                            <ChevronRight size={16} className="shrink-0 text-white/30" />
                        </Link>
                    ))}
                </div>
            )}
            <Link to="/ejercicios" className="btn-ghost w-full"><Video size={18} /> {t('trainerVideo.browse')}</Link>
        </div>
    );
};
