import { publicUrl } from './community';
import { backendAvailable, getSupabase, SUPABASE_URL } from './supabase';

// Trainers' demo videos for exercises (supabase/migrations/…_exercise_videos):
// an approved trainer uploads one per exercise and it shows on that
// exercise's page with their name. Anyone can watch (no account needed).

const BUCKET = 'exercise-videos';
// Good quality, still a demo: a minute and 100 MB at most.
export const DEMO_MAX_SECONDS = 60;
export const DEMO_MAX_BYTES = 100 * 1024 * 1024;
const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

export interface ExerciseVideo {
    id: string;
    trainerId: string;
    url: string;
    path: string;
    name: string;
    specialty: string;
    avatarUrl: string | null;
}

const videoUrl = (path: string, version?: string) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}${version ? `?v=${Date.parse(version) || ''}` : ''}`;

type Row = { id: string; trainer_id: string; video_path: string; name: string; specialty: string; avatar_path: string | null; avatar_updated: string | null; updated_at: string };

export const fetchExerciseVideos = async (exerciseId: string): Promise<ExerciseVideo[]> => {
    if (!backendAvailable()) return [];
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('exercise_videos_for', { p_exercise: exerciseId });
    if (error) throw error;
    return ((data ?? []) as Row[]).map(r => ({
        id: r.id, trainerId: r.trainer_id, path: r.video_path, url: videoUrl(r.video_path, r.updated_at), name: r.name, specialty: r.specialty,
        avatarUrl: publicUrl(r.avatar_path, r.avatar_updated ?? undefined),
    }));
};

const accountId = async () => {
    const supabase = await getSupabase();
    const user = (await supabase.auth.getSession()).data.session?.user;
    return { supabase, id: user && !user.is_anonymous ? user.id : null };
};

// Whether the signed-in person is an approved trainer (asked once per session).
let approved: Promise<boolean> | null = null;
let approvedFor: string | null = null;
export const canUploadDemos = async (): Promise<boolean> => {
    if (!backendAvailable()) return false;
    const { supabase, id } = await accountId();
    if (!id) return false;
    if (approvedFor !== id) {
        approvedFor = id;
        approved = Promise.resolve(supabase.rpc('is_approved_trainer')).then(({ data, error }) => !error && data === true);
    }
    return approved!;
};

// The length of a picked video, in seconds (NaN when it can't be read).
// NaN when this phone can't read it (a codec it doesn't play) or takes too long.
export const videoSeconds = (file: Blob) => new Promise<number>(resolve => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const done = (s: number) => { window.clearTimeout(timer); URL.revokeObjectURL(url); resolve(s); };
    const timer = window.setTimeout(() => done(NaN), 8000);
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(NaN);
    v.src = url;
});

// Uploads (or replaces) my video for an exercise.
export const uploadExerciseVideo = async (exerciseId: string, file: Blob, onProgress?: (phase: 'upload' | 'save') => void) => {
    const { supabase, id } = await accountId();
    if (!id) throw new Error('account required');
    const type = EXT[file.type] ? file.type : 'video/mp4';
    const path = `${id}/${exerciseId}-${Date.now()}.${EXT[type]}`;
    onProgress?.('upload');
    const { error: upload } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: type, upsert: false });
    if (upload) throw upload;
    onProgress?.('save');
    const { data: before } = await supabase.from('exercise_videos').select('video_path').eq('exercise_id', exerciseId).eq('trainer_id', id).maybeSingle();
    const { error } = await supabase.from('exercise_videos').upsert({ exercise_id: exerciseId, trainer_id: id, video_path: path }, { onConflict: 'exercise_id,trainer_id' });
    if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw error;
    }
    // The previous file isn't needed any more.
    const old = (before as { video_path?: string } | null)?.video_path;
    if (old && old !== path) await supabase.storage.from(BUCKET).remove([old]);
};

export const deleteExerciseVideo = async (exerciseId: string) => {
    const { supabase, id } = await accountId();
    if (!id) return;
    const { data } = await supabase.from('exercise_videos').select('video_path').eq('exercise_id', exerciseId).eq('trainer_id', id).maybeSingle();
    const { error } = await supabase.from('exercise_videos').delete().eq('exercise_id', exerciseId).eq('trainer_id', id);
    if (error) throw error;
    const path = (data as { video_path?: string } | null)?.video_path;
    if (path) await supabase.storage.from(BUCKET).remove([path]);
};

// My uploaded videos (the trainer panel lists them).
export const fetchMyExerciseVideos = async (): Promise<{ exerciseId: string; hidden: boolean; updatedAt: string }[]> => {
    const { supabase, id } = await accountId();
    if (!id) return [];
    const { data, error } = await supabase.from('exercise_videos').select('exercise_id, hidden, updated_at').eq('trainer_id', id).order('updated_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as { exercise_id: string; hidden: boolean; updated_at: string }[]).map(r => ({ exerciseId: r.exercise_id, hidden: r.hidden, updatedAt: r.updated_at }));
};
