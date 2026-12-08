import { describe, expect, it } from 'vitest';
import { equipmentLabel, EXERCISES, exercisePhotos, getExercise, LIBRARY, MUSCLE_ORDER } from './exercises';
import gifs from './library/gifs.json';
import stepsEn from './library/steps-en.json';
import { gifFor, LIBRARY_PHOTOS } from './library';

describe('exercise library', () => {
    it('adds hundreds of exercises without clashing with the curated ones', () => {
        expect(LIBRARY.length).toBeGreaterThan(500);
        const ids = new Set(EXERCISES.map(e => e.id));
        for (const e of LIBRARY) {
            expect(e.id.startsWith('lib-')).toBe(true);
            expect(ids.has(e.id)).toBe(false);
            ids.add(e.id);
        }
    });

    it('can be looked up and opened, but stays out of the curated list', () => {
        const e = LIBRARY[0];
        expect(getExercise(e.id)).toBe(e);
        expect(e.kind).toBe('library');
        expect(EXERCISES.some(x => x.id === e.id)).toBe(false);
    });

    it('has valid muscles, equipment, photos and steps for every exercise', () => {
        const steps = stepsEn as Record<string, string[]>;
        for (const e of LIBRARY) {
            expect(MUSCLE_ORDER).toContain(e.muscle);
            expect(equipmentLabel(e.equipment)).toBeTruthy();
            expect(e.name.en).toBeTruthy();
            expect(exercisePhotos(e.id)?.[0].startsWith(LIBRARY_PHOTOS)).toBe(true);
            expect(Array.isArray(steps[e.id])).toBe(true);
            if (e.category === 'stretching') expect(e.timed).toBe(true);
            if (e.equipment === 'peso corporal') expect(e.stepKg).toBe(0);
        }
        // A handful of source entries come without written steps (photos only).
        expect(LIBRARY.filter(e => steps[e.id].length === 0).length).toBeLessThan(10);
    });

    it('gives animations to library and curated exercises that have one', () => {
        const withGif = LIBRARY.find(e => e.gif)!;
        expect(gifFor(withGif)).toMatch(/^https:\/\/static\.exercisedb\.dev\/media\/\w+\.gif$/);
        for (const id of Object.keys(gifs)) {
            const ex = getExercise(id);
            expect(ex?.kind).not.toBe('library');
            expect(gifFor(ex!)).toContain('.gif');
        }
        expect(gifFor(LIBRARY.find(e => !e.gif)!)).toBeNull();
    });
});
