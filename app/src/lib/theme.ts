import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export type Theme = 'system' | 'light' | 'dark';

// Page background of each theme (--ink in index.css), for the browser and
// native bars around the app.
const BACKGROUND = { dark: '#0d0d0f', light: '#f4f5f7' } as const;

// Dark (carbon, the brand look) unless the person picks Light or System in Settings.
export const DEFAULT_THEME: Theme = 'dark';

const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined;
let preference: Theme = DEFAULT_THEME;

export const resolvedTheme = (pref: Theme = preference): 'light' | 'dark' =>
    pref === 'system' ? (media?.matches === false ? 'light' : 'dark') : pref;

const paint = () => {
    const theme = resolvedTheme();
    document.documentElement.classList.toggle('light', theme === 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BACKGROUND[theme]);
    if (Capacitor.isNativePlatform()) {
        // Style.Dark = light text, for the dark theme.
        void StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
        if (Capacitor.getPlatform() === 'android') {
            void StatusBar.setBackgroundColor({ color: BACKGROUND[theme] }).catch(() => {});
            // Both bars (status and navigation), kept when the phone switches
            // light/dark; StatusBar alone only covers the top bar.
            void SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
        }
    }
};

// Applied before the first render, and again whenever the setting or (in
// "system" mode) the phone's appearance changes.
export const applyTheme = (pref: Theme) => {
    preference = pref;
    if (typeof document !== 'undefined') paint();
};

media?.addEventListener?.('change', () => {
    if (preference === 'system') paint();
});
