import { describe, expect, it } from 'vitest';
import type { Routine, Session } from '../store/types';
import { activeSeconds, createActiveWorkout, endRest, finishWorkout, isBurnWorkout, lastActivityAt, restSeconds, tidySession } from './workout';

const routine: Routine = {
    id: 'r1',
    name: 'Torso',
    source: 'custom',
    exercises: [
        { exerciseId: 'press-banca', sets: 3, repMin: 8, repMax: 12, restSec: 120 },
        { exerciseId: 'flexiones', sets: 2, repMin: 10, repMax: 15, restSec: 60 },
        { exerciseId: 'remo-barra', sets: 2, repMin: 8, repMax: 12, restSec: 90 },
    ],
};

const history: Session[] = [{
    id: 's1',
    routineId: 'r1',
    routineName: 'Torso',
    startedAt: '2026-10-01T18:00:00.000Z',
    endedAt: '2026-10-01T19:00:00.000Z',
    sets: [
        { id: 'a', exerciseId: 'press-banca', setIndex: 1, weightKg: 60, reps: 12, completedAt: '2026-10-01T18:05:00.000Z' },
        { id: 'b', exerciseId: 'press-banca', setIndex: 2, weightKg: 60, reps: 12, completedAt: '2026-10-01T18:08:00.000Z' },
        { id: 'c', exerciseId: 'flexiones', setIndex: 1, weightKg: 0, reps: 14, completedAt: '2026-10-01T18:20:00.000Z' },
    ],
}];

describe('createActiveWorkout', () => {
    const active = createActiveWorkout(routine, history, new Date('2026-10-07T18:00:00.000Z'));

    it('prefills the progression suggestion from history', () => {
        expect(active.exercises[0].sets).toHaveLength(3);
        expect(active.exercises[0].sets[0]).toMatchObject({ weightKg: 62.5, reps: 8, done: false });
        expect(active.exercises[1].sets[0]).toMatchObject({ weightKg: 0, reps: 15 });
    });

    it('starts new exercises at 0 kg and the bottom of the range', () => {
        expect(active.exercises[2].sets[0]).toMatchObject({ weightKg: 0, reps: 8 });
    });

    it('supports an empty free workout', () => {
        expect(createActiveWorkout(null, history).exercises).toEqual([]);
        expect(createActiveWorkout(null, history).routineName).toBe('Entreno libre');
    });
});

describe('finishWorkout', () => {
    it('keeps only completed sets and numbers them per exercise', () => {
        const active = createActiveWorkout(routine, history, new Date('2026-10-07T18:00:00.000Z'));
        active.exercises[0].sets[0].done = true;
        active.exercises[0].sets[2].done = true;
        active.exercises[1].sets[1].done = true;
        const session = finishWorkout(active, new Date('2026-10-07T19:00:00.000Z'))!;
        expect(session.sets.map(s => [s.exerciseId, s.setIndex])).toEqual([
            ['press-banca', 1], ['press-banca', 2], ['flexiones', 1],
        ]);
        expect(session.endedAt).toBe('2026-10-07T19:00:00.000Z');
        expect(session.routineId).toBe('r1');
    });

    it('a workout left open overnight ends a few minutes after its last set', () => {
        const active = createActiveWorkout(routine, history, new Date('2026-10-07T18:00:00.000Z'));
        active.exercises[0].sets[0].done = true;
        active.exercises[0].sets[0].completedAt = '2026-10-07T18:40:00.000Z';
        const session = finishWorkout(active, new Date('2026-10-08T08:00:00.000Z'))!;
        expect(session.endedAt).toBe('2026-10-07T18:45:00.000Z');
        expect(session.activeSec).toBe(45 * 60);
    });

    it('discards a workout without completed sets', () => {
        expect(finishWorkout(createActiveWorkout(routine, history))).toBeNull();
    });
});

describe('active clock', () => {
    const at = (s: number) => Date.parse('2026-10-19T10:00:00.000Z') + s * 1000;
    const base = { ...createActiveWorkout(routine, [], new Date(at(0))), restedMs: 0 };

    it('runs the whole session and leaves out the rests', () => {
        expect(activeSeconds(base, at(90))).toBe(90);
        // A 60 s rest started at 90 s: frozen while it lasts.
        const resting = { ...base, restEndsAt: at(150), restTotalSec: 60 };
        expect(activeSeconds(resting, at(120))).toBe(90);
        expect(activeSeconds(resting, at(150))).toBe(90);
        // Its time stays out after it ends, whether it ran out or was skipped.
        expect(activeSeconds(resting, at(170))).toBe(110);
        const skipped = endRest(resting, at(100));
        expect(skipped.restEndsAt).toBeNull();
        expect(skipped.restedMs).toBe(10_000);
        expect(activeSeconds(skipped, at(200))).toBe(190);
        // The rest time counts what the active time leaves out.
        expect(restSeconds(resting, at(120))).toBe(30);
        expect(restSeconds(resting, at(170))).toBe(60);
        expect(restSeconds(skipped, at(200))).toBe(10);
    });

    it('is on for cardio and fat-burning workouts', () => {
        expect(isBurnWorkout(base)).toBe(false);
        expect(isBurnWorkout(base, 'grasa')).toBe(true);
        expect(isBurnWorkout({ ...base, dayKey: 'premium-home-burn:0' })).toBe(true);
        expect(isBurnWorkout({ ...base, exercises: [{ ...base.exercises[0], exerciseId: 'caminadora' }] })).toBe(true);
    });
});

describe('tidySession (a workout left open)', () => {
    it('keeps a normal session as it is', () => {
        expect(tidySession(history[0])).toBe(history[0]);
    });
    it('cuts the days a forgotten workout sat open to the time actually trained', () => {
        const left: Session = { ...history[0], endedAt: '2026-10-06T06:21:00.000Z', activeSec: 400_000, restSec: 5_000 };
        const fixed = tidySession(left);
        const min = (Date.parse(fixed.endedAt) - Date.parse(fixed.startedAt)) / 60_000;
        // 18:05 → 18:20 between the sets, plus 5 minutes before the first and after the last.
        expect(min).toBe(25);
        expect(fixed.startedAt).toBe('2026-10-01T18:00:00.000Z');
        expect(fixed.activeSec).toBeLessThanOrEqual(25 * 60);
        expect((fixed.activeSec ?? 0) + (fixed.restSec ?? 0)).toBeLessThanOrEqual(25 * 60);
        expect(fixed.sets).toEqual(left.sets);
    });
    it('counts at most 15 minutes for a long gap between two sets', () => {
        const left: Session = {
            ...history[0], endedAt: '2026-10-03T19:00:00.000Z',
            sets: [history[0].sets[0], { ...history[0].sets[1], completedAt: '2026-10-03T18:00:00.000Z' }],
        };
        const fixed = tidySession(left);
        expect((Date.parse(fixed.endedAt) - Date.parse(fixed.startedAt)) / 60_000).toBe(5 + 15 + 5);
    });
    it('a session with no sets keeps at most 15 minutes', () => {
        const fixed = tidySession({ ...history[0], sets: [], endedAt: '2026-10-05T19:00:00.000Z' });
        expect((Date.parse(fixed.endedAt) - Date.parse(fixed.startedAt)) / 60_000).toBe(15);
    });
    it('an end before the start is repaired too', () => {
        const fixed = tidySession({ ...history[0], endedAt: '2026-09-30T18:00:00.000Z' });
        expect(Date.parse(fixed.endedAt)).toBeGreaterThanOrEqual(Date.parse(fixed.startedAt));
    });
});

describe('lastActivityAt', () => {
    it('is the last set done, or the start', () => {
        const a = createActiveWorkout(routine, [], new Date('2026-10-01T18:00:00.000Z'));
        expect(lastActivityAt(a)).toBe(Date.parse('2026-10-01T18:00:00.000Z'));
        a.exercises[0].sets[0].completedAt = '2026-10-01T18:30:00.000Z';
        expect(lastActivityAt(a)).toBe(Date.parse('2026-10-01T18:30:00.000Z'));
    });
});
