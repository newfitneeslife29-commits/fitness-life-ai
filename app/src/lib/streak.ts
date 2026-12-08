import { useEffect, useMemo } from 'react';
import { toast } from '../components/feedback';
import { t } from '../i18n';
import { activitySummary, localDay } from './activity';
import { scheduleAlert } from './native';
import { currentPause, pausedDays } from './pause';
import { useStore } from '../store/store';

// The streak: days in a row using the app (training counts too). One soft
// reminder when two days go by without training ("your streak is waiting"),
// once per break: every workout moves it two days ahead. Milestones get a cheer.

export const STREAK_MILESTONES = [7, 14, 30, 50, 100, 200, 365];
const ALERT_HOUR = 19;

// Trained on day D, nothing on D+1 and D+2: at 7 pm of D+2. Never before the
// first workout, and never in the past (coming back after a long break).
export const comebackAlertAt = (lastTraining: Date | null, now = new Date()) => {
    if (!lastTraining) return null;
    const at = new Date(lastTraining.getFullYear(), lastTraining.getMonth(), lastTraining.getDate() + 2, ALERT_HOUR, 0, 0);
    return at.getTime() > now.getTime() ? at : null;
};

export const useStreak = () => {
    const activeDays = useStore(s => s.activeDays);
    const sessions = useStore(s => s.sessions);
    const pause = useStore(s => s.profile?.pause);
    const past = useStore(s => s.profile?.pastPauses);
    const today = localDay(new Date());
    return useMemo(
        () => activitySummary(activeDays ?? [], sessions, new Date(), pausedDays({ pause, pastPauses: past })),
        [activeDays, sessions, pause, past, today],
    );
};

export const useStreakAlerts = () => {
    const { activeStreak } = useStreak();
    // No reminder while resting or injured: the streak waits.
    const on = useStore(s => s.profile !== null && s.profile.streakReminder !== false && !currentPause(s.profile));
    const lang = useStore(s => s.lang);
    const openedToday = useStore(s => s.activeDays?.includes(localDay(new Date())) ?? false);
    // The last workout or cardio (newest first in both lists).
    const last = useStore(s => [s.sessions[0]?.startedAt, s.cardio?.[0]?.startedAt].filter(Boolean).sort().pop() ?? null);
    useEffect(() => {
        const at = on ? comebackAlertAt(last ? new Date(last) : null) : null;
        void scheduleAlert('streak', at && { at, title: t('streak.alertTitle'), body: t('streak.alertBody'), link: '/' });
    }, [last, on, lang]);
    // A cheer on the day a milestone is reached.
    useEffect(() => {
        if (!openedToday || !STREAK_MILESTONES.includes(activeStreak)) return;
        const key = 'fitness-life:streak-cheer';
        const mark = `${localDay(new Date())}:${activeStreak}`;
        try {
            if (localStorage.getItem(key) === mark) return;
            localStorage.setItem(key, mark);
        } catch { return; }
        toast(t('streak.milestone', { n: activeStreak }), 4000);
    }, [activeStreak, openedToday]);
};
