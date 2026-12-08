import { useEffect } from 'react';
import { toast } from '../components/feedback';
import { getExercise } from '../data/exercises';
import { t, type Key } from '../i18n';
import { actions, getState, useStore } from '../store/store';
import type { AppState, JoinedChallenge } from '../store/types';
import { localDay } from './activity';
import { scheduleAlert } from './native';
import { stepsOn } from './movement';
import { CHALLENGE_OFF } from './shop';
import { getSupabase } from './supabase';

// 30-day challenges: the app counts the progress from the person's own data
// (workouts, steps, walks…) and, with an account, sends it for the
// leaderboard of everyone doing the same challenge.

export const CHALLENGE_DAYS = 30;
const DAY_MS = 86_400_000;

type Data = Pick<AppState, 'sessions' | 'cardio' | 'steps' | 'activeDays'>;

export interface ChallengeDef {
    id: string;
    emoji: string;
    target: number;
    // Calendar challenges run on fixed dates of the year (month, day), not 30
    // days from joining: they can be joined from `open` until `end` (a season
    // can cross New Year: open in December, end in January).
    season?: { open: [number, number]; start: [number, number]; end: [number, number] };
    // Days it lasts from joining (or from the season's start, if joined
    // before it). Without it, a calendar challenge lasts its whole season.
    length?: number;
    // The campaign of the moment: offered to new users right after sign-up
    // and on the home screen while it can be joined.
    featured?: boolean;
    // Progress between `from` and `to` (local days "YYYY-MM-DD", both included).
    count: (data: Data, from: string, to: string) => number;
}

const inRange = (day: string, from: string, to: string) => day >= from && day <= to;
const dayOf = (iso: string) => localDay(new Date(iso));

const days = (from: string, to: string) => {
    const out: string[] = [];
    const [y, m, d] = from.split('-').map(Number);
    for (let i = 0; i <= CHALLENGE_DAYS; i++) {
        const day = localDay(new Date(y, m - 1, d + i));
        if (day > to) break;
        out.push(day);
    }
    return out;
};

const activeDaysIn = (data: Data, from: string, to: string) => new Set([
    ...(data.activeDays ?? []),
    ...data.sessions.map(s => dayOf(s.startedAt)),
    ...(data.cardio ?? []).map(c => dayOf(c.startedAt)),
].filter(d => inRange(d, from, to))).size;

export const CHALLENGES: ChallengeDef[] = [
    {
        // The January campaign: 21 days, active on 15 of them. Joinable from
        // Dec 26 to Jan 31; joined in December, it starts on January 1.
        id: 'reto21', emoji: '⚡', target: 15, length: 21, featured: true,
        season: { open: [12, 26], start: [1, 1], end: [1, 31] },
        count: activeDaysIn,
    },
    {
        // "25 days to Christmas": be active 20 of the days from Dec 1 to 25.
        id: 'advent', emoji: '🎄', target: 20,
        season: { open: [11, 25], start: [12, 1], end: [12, 25] },
        count: activeDaysIn,
    },
    { id: 'consistency', emoji: '🔥', target: 25, count: activeDaysIn },
    {
        id: 'workouts12', emoji: '🏋️', target: 12,
        count: (data, from, to) => data.sessions.filter(s => inRange(dayOf(s.startedAt), from, to)).length,
    },
    {
        id: 'steps10k', emoji: '👟', target: 20,
        count: (data, from, to) => days(from, to).filter(d => stepsOn({ steps: data.steps, cardio: data.cardio }, d) >= 10_000).length,
    },
    {
        id: 'core', emoji: '🧱', target: 15,
        count: (data, from, to) => new Set(data.sessions
            .filter(s => s.sets.some(x => !x.warmup && getExercise(x.exerciseId)?.muscle === 'core'))
            .map(s => dayOf(s.startedAt))
            .filter(d => inRange(d, from, to))).size,
    },
    {
        id: 'cardio', emoji: '🚴', target: 10,
        count: (data, from, to) => (data.cardio ?? []).filter(c => inRange(dayOf(c.startedAt), from, to)).length,
    },
];

export const challengeDef = (id: string) => CHALLENGES.find(c => c.id === id);
export const challengeName = (id: string) => t(`challenge.${id}.name` as Key);
export const challengeGoal = (id: string) => t(`challenge.${id}.goal` as Key);

export interface ChallengeStatus {
    progress: number;
    target: number;
    daysLeft: number;
    // 'soon': joined before the season's start.
    state: 'soon' | 'running' | 'done' | 'ended';
    start: Date;
}

const at = (year: number, [m, d]: [number, number]) => new Date(year, m - 1, d);

type Season = NonNullable<ChallengeDef['season']>;

// The dates of the season that `ref` falls in (or the next one): when it can
// be joined (`open` until `end`, exclusive) and when it starts.
export const seasonDates = (season: Season, ref: Date) => {
    const y = ref.getFullYear();
    const wraps = season.open[0] > season.end[0];
    const endYear = wraps && ref >= at(y, season.open) ? y + 1 : y;
    const yearOf = (md: [number, number]) => (wraps && md[0] >= season.open[0] ? endYear - 1 : endYear);
    return { open: at(yearOf(season.open), season.open), start: at(yearOf(season.start), season.start), end: at(endYear, [season.end[0], season.end[1] + 1]) };
};

// Calendar challenges show from `open` to the end of `end`.
export const challengeAvailable = (def: ChallengeDef, now = new Date()) => {
    if (!def.season) return true;
    const { open, end } = seasonDates(def.season, now);
    return now >= open && now < end;
};

// The challenge of the moment, if one can be joined now.
export const featuredChallenge = (now = new Date()) => CHALLENGES.find(c => c.featured && challengeAvailable(c, now));

// The days a joined challenge counts: its season, `length` days from joining
// (not before the season starts), or 30 days from joining.
const span = (def: ChallengeDef, joined: JoinedChallenge) => {
    const joinedAt = new Date(joined.joinedAt);
    if (!def.season) return { start: joinedAt, end: new Date(joinedAt.getTime() + CHALLENGE_DAYS * DAY_MS) };
    const season = seasonDates(def.season, joinedAt);
    if (!def.length) return { start: season.start, end: season.end };
    const start = joinedAt > season.start ? joinedAt : season.start;
    return { start, end: new Date(start.getTime() + def.length * DAY_MS) };
};

export const challengeStatus = (joined: JoinedChallenge, data: Data, now = new Date()): ChallengeStatus => {
    const def = challengeDef(joined.id)!;
    const { start, end } = span(def, joined);
    const from = localDay(start);
    const to = localDay(new Date(Math.min(end.getTime() - 1, now.getTime())));
    const progress = Math.min(def.target, def.count(data, from, to));
    const daysLeft = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));
    const state = joined.doneAt || progress >= def.target ? 'done' : now >= end ? 'ended' : now < start ? 'soon' : 'running';
    return { progress, target: def.target, daysLeft, state, start };
};

// ---------- Leaderboard ----------

export interface BoardRow { userId: string; name: string; avatarPath: string | null; avatarUpdated: string | null; progress: number; rank: number; me: boolean }

export const fetchBoard = async (id: string): Promise<BoardRow[]> => {
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('challenge_board', { challenge: id });
    if (error) throw error;
    return ((data ?? []) as { user_id: string; name: string; avatar_path: string | null; avatar_updated: string | null; progress: number; rank: number; me: boolean }[])
        .map(r => ({ userId: r.user_id, name: r.name, avatarPath: r.avatar_path, avatarUpdated: r.avatar_updated, progress: r.progress, rank: Number(r.rank), me: r.me }));
};

export const fetchPeople = async (): Promise<Record<string, number>> => {
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('challenge_counts');
    if (error) return {};
    return Object.fromEntries(((data ?? []) as { challenge: string; people: number }[]).map(r => [r.challenge, r.people]));
};

const sentProgress = new Map<string, string>();
const sendProgress = async (joined: JoinedChallenge, progress: number) => {
    const key = `${joined.joinedAt}:${progress}`;
    if (sentProgress.get(joined.id) === key) return;
    const supabase = await getSupabase();
    const { error } = await supabase.from('challenge_entries').upsert(
        { challenge: joined.id, user_id: getState().account!.id, joined_at: joined.joinedAt, progress, updated_at: new Date().toISOString() },
        { onConflict: 'challenge,user_id' },
    );
    if (!error) sentProgress.set(joined.id, key);
};

export const leaveBoard = async (id: string) => {
    if (!getState().account) return;
    const supabase = await getSupabase();
    await supabase.from('challenge_entries').delete().eq('challenge', id).eq('user_id', getState().account!.id);
    sentProgress.delete(id);
};

// Keeps progress, medals and the leaderboard up to date as the data changes.
export const useChallenges = () => {
    const joined = useStore(s => s.challenges);
    const sessions = useStore(s => s.sessions);
    const cardio = useStore(s => s.cardio);
    const steps = useStore(s => s.steps);
    const activeDays = useStore(s => s.activeDays);
    const account = useStore(s => s.account?.id ?? null);
    useEffect(() => {
        if (!joined?.length) return;
        const data = { sessions, cardio, steps, activeDays };
        for (const j of joined) {
            if (!challengeDef(j.id)) continue;
            const status = challengeStatus(j, data);
            if (status.state === 'done' && !j.doneAt) {
                actions.markChallengeDone(j.id);
                toast(`${t('challenges.completedToast', { name: challengeName(j.id) })} ${t('challenges.rewardToast', { n: CHALLENGE_OFF })}`, 6000);
            }
            if (account && status.state !== 'ended') void sendProgress(j, status.progress).catch(() => {});
        }
    }, [joined, sessions, cardio, steps, activeDays, account]);
};

// ---------- Campaign notifications ----------
// Only two, both for the featured challenge: the morning sign-up opens
// (for whoever isn't in yet, and only if notifications are already allowed)
// and the morning it starts (for whoever joined before).

const at10 = (d: Date, hour: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0);

export const campaignAlerts = (joined: JoinedChallenge[] | undefined, now = new Date()) => {
    const def = CHALLENGES.find(c => c.featured && c.season);
    if (!def?.season) return { open: null, start: null };
    // This season, or the next one once this one is over.
    let season = seasonDates(def.season, now);
    if (now >= season.end) season = seasonDates(def.season, new Date(now.getFullYear(), def.season.open[0] - 1, def.season.open[1]));
    const { open, start } = season;
    const mine = joined?.find(j => j.id === def.id);
    // Joined for this season (not a previous year's).
    const inSeason = !!mine && seasonDates(def.season, new Date(mine.joinedAt)).start.getTime() === start.getTime();
    const name = challengeName(def.id);
    return {
        open: !inSeason && now < open ? { at: at10(open, 10), title: t('campaign.openTitle', { emoji: def.emoji, name }), body: t('campaign.openBody'), link: '/' } : null,
        start: inSeason && now < start ? { at: at10(start, 9), title: t('campaign.startTitle', { emoji: def.emoji, name }), body: t('campaign.startBody', { days: def.length ?? CHALLENGE_DAYS }), link: '/' } : null,
    };
};

export const useCampaignAlerts = () => {
    const joined = useStore(s => s.challenges);
    const lang = useStore(s => s.lang);
    const onboarded = useStore(s => s.profile !== null);
    useEffect(() => {
        if (!onboarded) return;
        const alerts = campaignAlerts(joined);
        void scheduleAlert('challengeOpen', alerts.open, { ask: false });
        void scheduleAlert('challengeStart', alerts.start);
    }, [joined, lang, onboarded]);
};
