import catalog from './library/catalog.json';
import gifs from './library/gifs.json';
import type { Equipment, Exercise, Muscle } from './exercises';

// The full exercise library: ~740 extra exercises from free-exercise-db
// (public domain), on top of the curated ones in exercises.ts. They can be
// looked up, opened and added to routines, but plans and automatic swaps only
// use the curated list (they are `kind: 'library'`).
//
// Photos and animations are loaded from public CDNs at runtime, so the app
// stays small. Each source is one constant, easy to point somewhere else.
export const LIBRARY_PHOTOS = `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${catalog.fedbSha}/exercises`;
// ExerciseDB (AscendAPI) animations: small 180 px GIFs, shown at their size.
export const EXERCISEDB_GIFS = 'https://static.exercisedb.dev/media';

type Row = {
    id: string; src: string; en: string; es?: string; muscle: string; secondary?: string[];
    equipment: string; category: string; level: string; gif?: string;
};

export interface LibraryExercise extends Exercise {
    kind: 'library';
    photos: [string, string];
    gif?: string;
    level: 'beginner' | 'intermediate';
    category: string;
}

const STEP_KG: Partial<Record<Equipment, number>> = { barra: 2.5, mancuernas: 2, maquina: 2.5, polea: 2.5, kettlebell: 4 };
const NO_TIP = { es: '', en: '', pt: '' };

export const LIBRARY: LibraryExercise[] = (catalog.exercises as Row[]).map(r => {
    const equipment = r.equipment as Equipment;
    const stretch = r.category === 'stretching';
    return {
        id: r.id,
        // Spanish when translated; English everywhere else.
        name: { es: r.es ?? r.en, en: r.en, pt: r.en },
        muscle: r.muscle as Muscle,
        ...(r.secondary ? { secondary: r.secondary as Muscle[] } : {}),
        equipment,
        stepKg: stretch ? 0 : STEP_KG[equipment] ?? 0,
        ...(stretch ? { timed: true } : {}),
        kind: 'library',
        tip: NO_TIP,
        photos: [`${LIBRARY_PHOTOS}/${r.src}/0.jpg`, `${LIBRARY_PHOTOS}/${r.src}/1.jpg`],
        ...(r.gif ? { gif: r.gif } : {}),
        level: r.level as LibraryExercise['level'],
        category: r.category,
    };
});

// Animations for curated exercises that have no video of their own.
const CURATED_GIFS = gifs as Record<string, string>;
export const gifFor = (ex: Exercise): string | null => {
    const id = ex.kind === 'library' ? (ex as LibraryExercise).gif : CURATED_GIFS[ex.id];
    return id ? `${EXERCISEDB_GIFS}/${id}.gif` : null;
};

// Step-by-step instructions, loaded the first time one is opened.
const loaded: Partial<Record<'es' | 'en', Promise<Record<string, string[]>>>> = {};
export const loadLibrarySteps = (lang: string): Promise<Record<string, string[]>> => {
    const key = lang === 'es' ? 'es' : 'en';
    loaded[key] ??= key === 'es'
        ? import('./library/es.json').then(m => {
            const es = m.default as Record<string, { steps: string[] }>;
            return Object.fromEntries(Object.entries(es).map(([id, v]) => [id, v.steps]));
        })
        : import('./library/steps-en.json').then(m => m.default as Record<string, string[]>);
    return loaded[key]!;
};
