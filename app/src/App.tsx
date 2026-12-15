import { Apple, ChevronDown, ChevronUp, House, LineChart, ListChecks, Settings as SettingsIcon, Timer, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AppGuide, guideSeen } from './components/AppGuide';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedbackHost, toast } from './components/feedback';
import { OfflineNotice } from './components/OfflineNotice';
import { UpdateBanner } from './components/UpdateBanner';
import { LaunchSplash } from './components/Welcome';
import { t } from './i18n';
import { localDay } from './lib/activity';
import { sessionName } from './lib/names';
import { useMealReminders } from './lib/mealplan';
import { useMovementSync } from './lib/movement';
import { usePush } from './lib/push';
import { useStreakAlerts } from './lib/streak';
import { useFastingAlert } from './lib/fasting';
import { useCoachRoutines } from './lib/trainerTools';
import { useCampaignAlerts, useChallenges } from './lib/challenges';
import { useWaterReminders } from './lib/waterReminders';
import { useWeeklySummaryAlert } from './lib/weeklySummary';
import { useFriendsWeekSync } from './lib/friendsWeek';
import { useHomeWidget } from './lib/widget';
import { useRecoveryAlerts } from './lib/recovery';
import { useTrainingReminders } from './lib/reminders';
import { useTracking } from './lib/tracker';
import { cancelRestAlert, initNative } from './lib/native';
import Achievements from './pages/Achievements';
import Activity from './pages/Activity';
import WeeklySummaryPage from './pages/WeeklySummary';
import Cardio from './pages/Cardio';
import Move from './pages/Move';
import MemberProfile from './pages/MemberProfile';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import ExerciseDetail from './pages/ExerciseDetail';
import Exercises from './pages/Exercises';
import GuideDetail from './pages/GuideDetail';
import Learn from './pages/Learn';
import Programs from './pages/Programs';
import Nutrition from './pages/Nutrition';
import Foods from './pages/Foods';
import Community from './pages/Community';
import Compare from './pages/Compare';
import Challenges from './pages/Challenges';
import Invite from './pages/Invite';
import Shopping from './pages/Shopping';
import Ranking from './pages/Ranking';
import AboutUs from './pages/AboutUs';
import Feedback from './pages/Feedback';
import FreePlans from './pages/FreePlans';
import Mom from './pages/Mom';
import TrainerApply from './pages/TrainerApply';
import TrainerAdmin from './pages/TrainerAdmin';
import Redeem from './pages/Redeem';
import GiftAdmin from './pages/GiftAdmin';
import FoodAdmin from './pages/FoodAdmin';
import TrainerChat from './pages/TrainerChat';
import TrainerPanel from './pages/TrainerPanel';
import Trainers from './pages/Trainers';
import Privacy from './pages/Privacy';
import Sources from './pages/Sources';
import AuthScreen, { PasswordRecovery } from './pages/Auth';
import { AUTH_LINK_FAILED_EVENT, authAvailable, initAuth } from './lib/auth';
import Premium from './pages/Premium';
import Onboarding from './pages/Onboarding';
import Progress from './pages/Progress';
import RoutineEditor from './pages/RoutineEditor';
import Routines from './pages/Routines';
import SessionDetail from './pages/SessionDetail';
import Settings from './pages/Settings';
import Today from './pages/Today';
import Trainer from './pages/Trainer';
import Women from './pages/Women';
import Wrapped from './pages/Wrapped';
import Workout from './pages/Workout';
import { actions, useStore } from './store/store';
import { showFemaleDemos } from './data/motion';
import { ChallengeShareSheet, useChallengeShareOpen } from './components/ChallengeShare';
import { FeaturedInvite, shouldInviteFeatured } from './components/FeaturedChallenge';
import { takeTrialOffer } from './lib/premium';
import { refreshPromo } from './lib/promo';

const TABS = [
    { to: '/', label: () => t('nav.today'), icon: House },
    { to: '/rutinas', label: () => t('nav.routines'), icon: ListChecks },
    { to: '/nutricion', label: () => t('nav.nutrition'), icon: Apple },
    { to: '/progreso', label: () => t('nav.progress'), icon: LineChart },
    { to: '/comunidad', label: () => t('nav.community'), icon: Users },
    { to: '/ajustes', label: () => t('nav.settings'), icon: SettingsIcon },
];

const BottomNav = () => (
    <nav aria-label={t('nav.main')} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-lg">
            {TABS.map(({ to, label, icon: Icon }) => (
                <li key={to} className="flex-1">
                    <NavLink to={to} end={to === '/'}
                        className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${isActive ? 'text-brand' : 'text-white/50 hover:text-white'}`}>
                        <Icon size={22} strokeWidth={1.75} />
                        <span className="max-w-full truncate px-0.5">{label()}</span>
                    </NavLink>
                </li>
            ))}
        </ul>
    </nav>
);

// Shown on every tab while a workout is running, so it is never lost: a slim
// pill that can be folded down to a small round button in the corner.
const BANNER_KEY = 'fitness-life:active-banner-small';
const ActiveBanner = () => {
    const active = useStore(s => s.active);
    const navigate = useNavigate();
    const [small, setSmall] = useState(() => {
        try { return sessionStorage.getItem(BANNER_KEY) === '1'; } catch { return false; }
    });
    if (!active) return null;
    const fold = (value: boolean) => {
        setSmall(value);
        try { sessionStorage.setItem(BANNER_KEY, value ? '1' : '0'); } catch { /* stays for this screen */ }
    };
    const place = 'fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40';
    if (small) {
        return (
            <div className={`${place} right-3 flex items-center rounded-full bg-brand text-ink shadow-lg shadow-black/40`}>
                <button onClick={() => fold(false)} aria-label={t('active.expand')} className="py-2.5 pl-2.5 pr-1"><ChevronUp size={16} /></button>
                <button onClick={() => navigate('/entreno')} aria-label={`${t('active.banner')}: ${sessionName(active)}`} className="flex h-10 w-10 items-center justify-center"><Timer size={20} /></button>
            </div>
        );
    }
    return (
        <div className={`${place} inset-x-3 mx-auto flex max-w-md items-center rounded-full bg-brand text-ink shadow-lg shadow-black/40`}>
            <button onClick={() => navigate('/entreno')} className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-4 text-left text-sm">
                <Timer size={16} className="shrink-0" /> <span className="shrink-0 font-semibold">{t('active.banner')}</span>
                <span className="truncate font-medium opacity-80">· {sessionName(active)}</span>
            </button>
            <button onClick={() => fold(true)} aria-label={t('active.collapse')} className="shrink-0 py-2 pl-2 pr-3.5"><ChevronDown size={18} /></button>
        </div>
    );
};

const Shell = ({ children }: { children: ReactNode }) => {
    const { pathname } = useLocation();
    const hasActive = useStore(s => s.active !== null);
    return (
        // Extra bottom room while the "workout in progress" banner is showing.
        <div className={`pt-safe mx-auto min-h-dvh max-w-lg ${hasActive ? 'pb-[calc(7.5rem+env(safe-area-inset-bottom))]' : 'pb-nav'}`}>
            <UpdateBanner className="relative z-10 mx-4 mt-3" />
            <OfflineNotice className="relative z-10 mx-4 mt-3" />
            <div key={pathname} className="animate-fade"><ErrorBoundary>{children}</ErrorBoundary></div>
            <ActiveBanner />
            <BottomNav />
        </div>
    );
};

const ScrollToTop = () => {
    const { pathname } = useLocation();
    // Braces matter: newer Chrome returns a Promise from scrollTo, and React
    // would take any returned value as the effect's cleanup and call it.
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);
    return null;
};

export default function App() {
    const [intro, setIntro] = useState(true);
    const splash = intro && <LaunchSplash onDone={() => setIntro(false)} />;
    const hasProfile = useStore(s => s.profile !== null);
    // Women see the women's version of the exercise demos that have one.
    showFemaleDemos(useStore(s => s.profile?.sex === 'mujer'));
    const lang = useStore(s => s.lang); // remount everything when the language changes
    const navigate = useNavigate();
    const askAccount = useStore(s => !s.account && !s.authPrompted) && authAvailable();
    // New users: the tour of the app, once, right after setting up their plan.
    const [tour, setTour] = useState(() => !guideSeen());
    const newUser = useStore(s => s.sessions.length === 0);
    // The campaign challenge of the moment, offered once (new users right
    // after sign-up, everyone else on their next visit).
    const [inviteClosed, setInviteClosed] = useState(false);
    const invite = useStore(s => shouldInviteFeatured(s.challenges)) && !inviteClosed;
    const sharing = useChallengeShareOpen();
    useEffect(() => {
        initNative(() => navigate(-1));
    }, [navigate]);
    useEffect(initAuth, []);
    // A sign-in or reset link that can't be used (expired, already used).
    useEffect(() => {
        const failed = () => toast(t('auth.linkFailed'), 5000);
        window.addEventListener(AUTH_LINK_FAILED_EVENT, failed);
        return () => window.removeEventListener(AUTH_LINK_FAILED_EVENT, failed);
    }, []);
    useRecoveryAlerts();
    useMealReminders();
    useTrainingReminders();
    useMovementSync();
    useTracking();
    usePush();
    useStreakAlerts();
    useCampaignAlerts();
    useFastingAlert();
    useCoachRoutines();
    useChallenges();
    useWaterReminders();
    useWeeklySummaryAlert();
    useFriendsWeekSync();
    useHomeWidget();
    // A finished or discarded workout has no rest left to announce (the
    // workout page unmounts before it could cancel the alert itself).
    const workoutOpen = useStore(s => s.active !== null);
    useEffect(() => {
        if (!workoutOpen) void cancelRestAlert();
    }, [workoutOpen]);
    // "Your activity": one mark per day the app is used.
    useEffect(() => {
        const mark = () => { if (document.visibilityState === 'visible') actions.markActiveToday(localDay(new Date())); };
        mark();
        document.addEventListener('visibilitychange', mark);
        return () => document.removeEventListener('visibilitychange', mark);
    }, []);
    // Free Premium promotion: its end date comes from the server (promo.ts).
    useEffect(() => {
        const check = () => { if (document.visibilityState === 'visible') void refreshPromo(); };
        check();
        document.addEventListener('visibilitychange', check);
        return () => document.removeEventListener('visibilitychange', check);
    }, []);
    // A workout left open for hours (phone in the pocket, app forgotten) is
    // closed on its own, so its clock doesn't keep running for days.
    useEffect(() => {
        const check = () => {
            if (document.visibilityState !== 'visible') return;
            const closed = actions.closeStaleWorkout();
            if (closed) toast(t(closed === 'saved' ? 'workout.autoClosed' : 'workout.autoDiscarded'), 5000);
        };
        check();
        document.addEventListener('visibilitychange', check);
        const timer = window.setInterval(check, 5 * 60_000);
        return () => { document.removeEventListener('visibilitychange', check); window.clearInterval(timer); };
    }, []);
    if (!hasProfile) return <><Onboarding /><FeedbackHost /><PasswordRecovery />{splash}</>;
    // Right after the plan questions (and people who used the app before
    // accounts existed): offer an account, once, to keep the plan safe.
    if (askAccount) {
        const done = () => actions.setAuthPrompted();
        return <><AuthScreen onDone={done} onSkip={done} savePlan={newUser} /><FeedbackHost />{splash}</>;
    }
    return (
        <>
            <ScrollToTop />
            <FeedbackHost />
            <PasswordRecovery />
            {splash}
            {/* First, the campaign challenge (one tap to join), then the tour. */}
            {/* Right after joining it, the card to share it (before the tour). */}
            <ChallengeShareSheet />
            {invite ? <FeaturedInvite onClose={() => setInviteClosed(true)} />
                : tour && newUser && !sharing && <AppGuide onClose={() => { setTour(false); if (takeTrialOffer()) navigate('/premium?bienvenida'); }} />}
            <Routes key={lang}>
                <Route path="/entreno" element={<ErrorBoundary><Workout /></ErrorBoundary>} />
                <Route path="/cardio" element={<ErrorBoundary><Cardio /></ErrorBoundary>} />
                <Route path="/guia" element={<AppGuide page onClose={() => navigate(-1)} />} />
                <Route path="/cuenta" element={<AuthScreen initialMode="signIn" onDone={() => navigate('/ajustes', { replace: true })} onBack={() => navigate(-1)} />} />
                <Route path="/" element={<Shell><Today /></Shell>} />
                <Route path="/rutinas" element={<Shell><Routines /></Shell>} />
                <Route path="/rutinas/:id" element={<Shell><RoutineEditor /></Shell>} />
                <Route path="/progreso" element={<Shell><Progress /></Shell>} />
                <Route path="/sesion/:id" element={<Shell><SessionDetail /></Shell>} />
                <Route path="/ejercicios" element={<Shell><Exercises /></Shell>} />
                <Route path="/ejercicios/:id" element={<Shell><ExerciseDetail /></Shell>} />
                <Route path="/aprende" element={<Shell><Learn /></Shell>} />
                <Route path="/aprende/:id" element={<Shell><GuideDetail /></Shell>} />
                <Route path="/programas" element={<Shell><Programs /></Shell>} />
                <Route path="/entrenador" element={<Shell><Trainer /></Shell>} />
                <Route path="/nutricion" element={<Shell><Nutrition /></Shell>} />
                <Route path="/nutricion/planes" element={<Shell><FreePlans /></Shell>} />
                <Route path="/nutricion/alimentos" element={<Shell><Foods /></Shell>} />
                <Route path="/nutricion/compras" element={<Shell><Shopping /></Shell>} />
                <Route path="/premium" element={<Shell><Premium /></Shell>} />
                <Route path="/comunidad" element={<Shell><Community /></Shell>} />
                <Route path="/retos" element={<Shell><Challenges /></Shell>} />
                <Route path="/comunidad/ranking" element={<Shell><Ranking /></Shell>} />
                <Route path="/invitar" element={<Shell><Invite /></Shell>} />
                <Route path="/codigo" element={<Shell><Redeem /></Shell>} />
                <Route path="/admin/codigos" element={<Shell><GiftAdmin /></Shell>} />
                <Route path="/admin/alimentos" element={<Shell><FoodAdmin /></Shell>} />
                <Route path="/comunidad/u/:id" element={<Shell><MemberProfile /></Shell>} />
                <Route path="/ajustes" element={<Shell><Settings /></Shell>} />
                <Route path="/mama" element={<Shell><Mom /></Shell>} />
                <Route path="/entrenadores" element={<Shell><Trainers /></Shell>} />
                <Route path="/entrenadores/aplicar" element={<Shell><TrainerApply /></Shell>} />
                <Route path="/entrenadores/admin" element={<Shell><TrainerAdmin /></Shell>} />
                <Route path="/entrenadores/panel" element={<Shell><TrainerPanel /></Shell>} />
                <Route path="/entrenadores/chat/:id" element={<ErrorBoundary><TrainerChat /></ErrorBoundary>} />
                <Route path="/sobre-nosotros" element={<Shell><AboutUs /></Shell>} />
                <Route path="/privacidad" element={<Shell><Privacy /></Shell>} />
                <Route path="/fuentes" element={<Shell><Sources /></Shell>} />
                <Route path="/comentarios" element={<Shell><Feedback /></Shell>} />
                <Route path="/logros" element={<Shell><Achievements /></Shell>} />
                <Route path="/actividad" element={<Shell><Activity /></Shell>} />
                <Route path="/resumen" element={<Shell><WeeklySummaryPage /></Shell>} />
                <Route path="/movimiento" element={<Shell><Move /></Shell>} />
                <Route path="/mujeres" element={<Shell><Women /></Shell>} />
                <Route path="/wrapped" element={<Shell><Wrapped /></Shell>} />
                <Route path="/antes-despues" element={<Shell><Compare /></Shell>} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </>
    );
}
