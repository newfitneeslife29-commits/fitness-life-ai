import { describe, expect, it } from 'vitest';
import { campaignAlerts, challengeAvailable, challengeDef, challengeStatus, featuredChallenge } from './challenges';
import type { Session } from '../store/types';

const session = (day: number, exerciseId = 'press-banca'): Session => {
    const at = new Date(2026, 9, day, 18).toISOString();
    return { id: `s${day}${exerciseId}`, routineId: null, routineName: 'X', startedAt: at, endedAt: at, sets: [{ id: 'a', exerciseId, setIndex: 0, weightKg: 0, reps: 10, completedAt: at }] };
};
const empty = { sessions: [] as Session[], cardio: [], steps: {}, activeDays: [] as string[] };

describe('30-day challenges', () => {
    const joined = { id: 'workouts12', joinedAt: new Date(2026, 9, 1, 9).toISOString() };

    it('counts only what happens after joining, for 30 days', () => {
        const data = { ...empty, sessions: [session(1), session(2), session(5)] };
        const before = { ...data, sessions: [...data.sessions, { ...session(1), id: 'old', startedAt: new Date(2026, 8, 28).toISOString() }] };
        expect(challengeStatus(joined, before, new Date(2026, 9, 10))).toMatchObject({ progress: 3, target: 12, daysLeft: 22, state: 'running' });
    });

    it('is done at the goal, and over after 30 days', () => {
        const twelve = { ...empty, sessions: Array.from({ length: 12 }, (_, i) => session(i + 1)) };
        expect(challengeStatus(joined, twelve, new Date(2026, 9, 15)).state).toBe('done');
        expect(challengeStatus(joined, { ...empty, sessions: [session(3)] }, new Date(2026, 10, 2)).state).toBe('ended');
    });

    it('core days, steps days and active days', () => {
        const core = { id: 'core', joinedAt: joined.joinedAt };
        expect(challengeStatus(core, { ...empty, sessions: [session(2, 'plancha'), session(2, 'crunch'), session(3, 'press-banca')] }, new Date(2026, 9, 5)).progress).toBe(1);
        const steps = { id: 'steps10k', joinedAt: joined.joinedAt };
        expect(challengeStatus(steps, { ...empty, steps: { '2026-10-02': 12000, '2026-10-03': 9000, '2026-10-04': 10000 } }, new Date(2026, 9, 5)).progress).toBe(2);
        const active = { id: 'consistency', joinedAt: joined.joinedAt };
        expect(challengeStatus(active, { ...empty, activeDays: ['2026-10-01', '2026-10-02'], sessions: [session(2), session(4)] }, new Date(2026, 9, 5)).progress).toBe(3);
    });
});

describe('25 days to Christmas (calendar challenge)', () => {
    const advent = challengeDef('advent')!;
    const joined = { id: 'advent', joinedAt: new Date(2026, 10, 27, 9).toISOString() };
    const active = (days: number[]) => ({ ...empty, activeDays: days.map(d => `2026-12-${String(d).padStart(2, '0')}`) });

    it('can be joined from Nov 25 to Dec 25 only', () => {
        expect(challengeAvailable(advent, new Date(2026, 10, 24, 12))).toBe(false);
        expect(challengeAvailable(advent, new Date(2026, 10, 25, 0, 1))).toBe(true);
        expect(challengeAvailable(advent, new Date(2026, 11, 25, 23))).toBe(true);
        expect(challengeAvailable(advent, new Date(2026, 11, 26, 0, 1))).toBe(false);
        expect(challengeAvailable(challengeDef('core')!, new Date(2026, 5, 1))).toBe(true);
    });

    it('counts active days from Dec 1, not from joining', () => {
        const data = { ...active([1, 2, 3]), activeDays: ['2026-11-28', '2026-12-01', '2026-12-02', '2026-12-03'] };
        expect(challengeStatus(joined, data, new Date(2026, 10, 29)).progress).toBe(0);
        expect(challengeStatus(joined, data, new Date(2026, 11, 3, 20))).toMatchObject({ progress: 3, target: 20, daysLeft: 23, state: 'running' });
    });

    it('is done at 20 days and over after Christmas', () => {
        expect(challengeStatus(joined, active(Array.from({ length: 20 }, (_, i) => i + 1)), new Date(2026, 11, 20, 20)).state).toBe('done');
        const late = challengeStatus(joined, active([1, 2]), new Date(2026, 11, 26, 9));
        expect(late.state).toBe('ended');
        expect(late.progress).toBe(2);
    });

    it('joining late still counts the days already active in December', () => {
        const lateJoin = { id: 'advent', joinedAt: new Date(2026, 11, 10).toISOString() };
        expect(challengeStatus(lateJoin, active([2, 5, 9, 10]), new Date(2026, 11, 10, 20)).progress).toBe(4);
    });
});

describe('the January 21-day challenge (featured)', () => {
    const reto = challengeDef('reto21')!;
    const active = (days: string[]) => ({ ...empty, activeDays: days });

    it('can be joined from Dec 26 to Jan 31, and is the featured one then', () => {
        expect(challengeAvailable(reto, new Date(2026, 11, 25, 12))).toBe(false);
        expect(challengeAvailable(reto, new Date(2026, 11, 26, 9))).toBe(true);
        expect(challengeAvailable(reto, new Date(2027, 0, 15))).toBe(true);
        expect(challengeAvailable(reto, new Date(2027, 0, 31, 23))).toBe(true);
        expect(challengeAvailable(reto, new Date(2027, 1, 1, 0, 1))).toBe(false);
        expect(featuredChallenge(new Date(2027, 0, 10))?.id).toBe('reto21');
        expect(featuredChallenge(new Date(2027, 5, 10))).toBeUndefined();
    });

    it('joined in December, it starts on January 1 and lasts 21 days', () => {
        const joined = { id: 'reto21', joinedAt: new Date(2026, 11, 28, 10).toISOString() };
        const data = active(['2026-12-29', '2027-01-01', '2027-01-02', '2027-01-21', '2027-01-22']);
        expect(challengeStatus(joined, data, new Date(2026, 11, 30)).state).toBe('soon');
        expect(challengeStatus(joined, data, new Date(2027, 0, 2, 20))).toMatchObject({ progress: 2, target: 15, state: 'running', daysLeft: 20 });
        const end = challengeStatus(joined, data, new Date(2027, 0, 23));
        expect(end.state).toBe('ended');
        expect(end.progress).toBe(3);
    });

    it('joined in January, 21 days from joining (even past January)', () => {
        const joined = { id: 'reto21', joinedAt: new Date(2027, 0, 25, 8).toISOString() };
        const days = Array.from({ length: 15 }, (_, i) => { const d = new Date(2027, 0, 25 + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
        const done = challengeStatus(joined, active(days), new Date(2027, 1, 10, 20));
        expect(done.state).toBe('done');
        expect(challengeStatus(joined, active([]), new Date(2027, 1, 10)).state).toBe('running');
        expect(challengeStatus(joined, active([]), new Date(2027, 1, 16)).state).toBe('ended');
    });
});

describe('campaign notifications', () => {
    it('before Dec 26: the sign-up announcement at 10:00 on Dec 26, nothing else', () => {
        const a = campaignAlerts([], new Date(2026, 11, 8, 12));
        expect(a.open?.at).toEqual(new Date(2026, 11, 26, 10, 0, 0));
        expect(a.start).toBeNull();
    });
    it('joined in December: no announcement, and "starts today" on Jan 1 at 9:00', () => {
        const a = campaignAlerts([{ id: 'reto21', joinedAt: new Date(2026, 11, 27, 18).toISOString() }], new Date(2026, 11, 28, 12));
        expect(a.open).toBeNull();
        expect(a.start?.at).toEqual(new Date(2027, 0, 1, 9, 0, 0));
    });
    it('after the start, and for last year’s entry, nothing', () => {
        expect(campaignAlerts([{ id: 'reto21', joinedAt: new Date(2027, 0, 2).toISOString() }], new Date(2027, 0, 3))).toEqual({ open: null, start: null });
        const old = campaignAlerts([{ id: 'reto21', joinedAt: new Date(2026, 0, 5).toISOString() }], new Date(2026, 11, 8));
        expect(old.start).toBeNull();
        expect(old.open?.at).toEqual(new Date(2026, 11, 26, 10, 0, 0));
    });
});
