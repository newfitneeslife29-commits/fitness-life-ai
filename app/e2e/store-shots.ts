import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COACH_CHAT, FRAMES, HEADLINES, SHOTS, type Frame, type Lang, type ShotId } from './store-shots.copy';

// The store screenshots (App Store, Google Play, Chromebook) and the download
// page's, from the real app in the dark style, with sample data. Not part of
// the test suite: run with `npm run store-shots` and look at /store.

const ROOT = path.join(import.meta.dirname, '..', '..');
// Outside test-results/, which Playwright empties on every run.
const RAW = path.join(os.tmpdir(), 'fitness-life-store-raw');
const LANGS: Lang[] = (process.env.SHOT_LANGS?.split(',') as Lang[] | undefined) ?? ['es', 'en', 'pt'];
const LOCALES: Record<Lang, string> = { es: 'es-ES', en: 'en-US', pt: 'pt-BR' };
// A Monday in the January challenge, at the classic 9:41.
const NOW = new Date('2027-01-11T09:41:00');
// The screens: an iPhone 6.9" and an iPad 13", each minus the status bar and
// the home bar.
type Device = 'phone' | 'tablet';
const DEVICES: Record<Device, { screen: { width: number; height: number }; status: number; home: number; scale: number }> = {
    phone: { screen: { width: 430, height: 932 }, status: 54, home: 34, scale: 3 },
    // iPad mini size: the app is a centred column on iPads, and here it fills more of the screen.
    tablet: { screen: { width: 744, height: 1133 }, status: 24, home: 20, scale: 2.5 },
};
const view = (d: Device) => ({ width: DEVICES[d].screen.width, height: DEVICES[d].screen.height - DEVICES[d].status - DEVICES[d].home });
const rawDir = (lang: Lang, d: Device) => path.join(RAW, d === 'phone' ? lang : `${lang}-tablet`);
const deviceOf = (frame: Frame): Device => frame.device ?? 'phone';

test.describe.configure({ mode: 'serial' });
test.setTimeout(15 * 60_000);

// ---------------------------------------------------------------- sample data

type State = Record<string, any>;
const day = (offset: number, h = 9, m = 0) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + offset, h, m);
const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let n = 0;
const id = (p: string) => `${p}-${++n}`;

const MEALS: Record<Lang, [string, number, number, number, number, number][]> = {
    // name, hour, kcal, protein, carbs, fat
    es: [['Avena con plátano y whey', 8, 480, 38, 62, 9], ['Pollo a la plancha con arroz y brócoli', 14, 640, 52, 68, 16]],
    en: [['Oats with banana and whey', 8, 480, 38, 62, 9], ['Grilled chicken with rice and broccoli', 14, 640, 52, 68, 16]],
    pt: [['Aveia com banana e whey', 8, 480, 38, 62, 9], ['Frango grelhado com arroz e brócolis', 14, 640, 52, 68, 16]],
};

// Five weeks of training on the plan, weights going up; today's workout
// (the newest) beats the squat record.
const seed = (base: State, lang: Lang): State => {
    const s = structuredClone(base);
    s.lang = lang;
    s.theme = 'dark';
    const routines: State[] = s.plan.routineIds.map((rid: string) => s.routines.find((r: State) => r.id === rid));
    const sessions: State[] = [];
    const trainingDays = [0, 2, 4]; // Mon, Wed, Fri
    let k = 0;
    for (let week = 5; week >= 0; week--) {
        for (const dow of trainingDays) {
            const offset = -week * 7 + dow;
            if (offset > 0) continue;
            const r = routines[k % routines.length];
            const progress = 5 - week + dow / 7;
            const start = day(offset, 18, 30);
            if (offset === 0) start.setHours(8, 20);
            const sets: State[] = [];
            let t = start.getTime();
            r.exercises.forEach((e: State, ei: number) => {
                const baseKg = [60, 50, 40, 30, 20, 15][ei] ?? 15;
                const kg = Math.round((baseKg + progress * 2.5 + (offset === 0 && ei === 0 ? 5 : 0)) / 2.5) * 2.5;
                for (let i = 0; i < e.sets; i++) {
                    t += (e.restSec + 40) * 1000;
                    sets.push({ id: id('set'), exerciseId: e.exerciseId, setIndex: i, weightKg: kg, reps: e.repMax - (i === e.sets - 1 ? 2 : 0), completedAt: new Date(t).toISOString() });
                }
            });
            sessions.push({ id: id('s'), routineId: r.id, routineName: r.name, dayKey: r.dayKey, startedAt: start.toISOString(), endedAt: new Date(t + 60_000).toISOString(), sets, activeSec: 1500, restSec: 1300 });
            k++;
        }
    }
    s.sessions = sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    s.plan.nextIndex = k % routines.length;
    // 23 days in a row with the app open.
    s.activeDays = Array.from({ length: 23 }, (_, i) => local(day(i - 22)));
    s.steps = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [local(day(i - 13)), i === 13 ? 6840 : 7000 + ((i * 1733) % 5200)]));
    s.stepsFrom = local(day(-40));
    s.water = { [local(NOW)]: 1250 };
    s.bodyWeights = Array.from({ length: 8 }, (_, i) => ({ id: id('w'), date: day(-i * 5, 7).toISOString(), weightKg: Math.round((78.2 + i * 0.35) * 10) / 10 }));
    s.meals = MEALS[lang].map(([name, h, kcal, protein, carbs, fat], i) => ({ id: id('m'), date: day(0, h, 10).toISOString(), name, source: i === 1 ? 'ai' : 'manual', kcal, protein, carbs, fat })).reverse();
    s.challenges = [{ id: 'reto21', joinedAt: day(-12, 20).toISOString() }];
    s.seenAchievements = [];
    const [q, a] = COACH_CHAT[lang];
    s.trainerChat = [{ id: id('c'), role: 'user', text: q, at: day(0, 8, 5).toISOString() }, { id: id('c'), role: 'assistant', text: a, at: day(0, 8, 5).toISOString() }];
    s.profile.createdAt = day(-40).toISOString();
    s.authPrompted = true;
    s.premium = { active: true, expiresAt: null, willRenew: true, manageUrl: null, checkedAt: NOW.toISOString() };
    return s;
};

// ------------------------------------------------------------------- the app

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const PHOTO_ANSWER: Record<Lang, object> = {
    es: { name: 'Pollo a la plancha con arroz', note: 'Calculé una ración de unos 150 g de pollo.', items: [
        { name: 'Pechuga de pollo a la plancha', grams: 150, kcal: 248, protein: 46, carbs: 0, fat: 5 },
        { name: 'Arroz con cúrcuma', grams: 160, kcal: 210, protein: 4, carbs: 45, fat: 2 },
        { name: 'Kale salteado', grams: 60, kcal: 45, protein: 2, carbs: 5, fat: 2 }] },
    en: { name: 'Grilled chicken with rice', note: 'I assumed about 150 g of chicken.', items: [
        { name: 'Grilled chicken breast', grams: 150, kcal: 248, protein: 46, carbs: 0, fat: 5 },
        { name: 'Turmeric rice', grams: 160, kcal: 210, protein: 4, carbs: 45, fat: 2 },
        { name: 'Sautéed kale', grams: 60, kcal: 45, protein: 2, carbs: 5, fat: 2 }] },
    pt: { name: 'Frango grelhado com arroz', note: 'Considerei cerca de 150 g de frango.', items: [
        { name: 'Peito de frango grelhado', grams: 150, kcal: 248, protein: 46, carbs: 0, fat: 5 },
        { name: 'Arroz com cúrcuma', grams: 160, kcal: 210, protein: 4, carbs: 45, fat: 2 },
        { name: 'Couve refogada', grams: 60, kcal: 45, protein: 2, carbs: 5, fat: 2 }] },
};

const mockBackend = async (page: Page, lang: Lang) => {
    await page.route('https://api.revenuecat.com/**', route => route.abort());
    await page.route('http://ai.test/**', async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('/auth/v1/signup')) {
            return route.fulfill({
                headers: cors, json: {
                    access_token: 'token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(NOW.getTime() / 1000) + 3600,
                    refresh_token: 'refresh', user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', is_anonymous: true },
                },
            });
        }
        if (url.includes('/functions/v1/nutrition-coach')) {
            const body = req.postDataJSON();
            const usage = { used: 4, limit: 300, premium: true };
            if (body.action === 'status') return route.fulfill({ headers: cors, json: { usage } });
            if (body.action === 'photo' || body.action === 'estimate') return route.fulfill({ headers: cors, json: PHOTO_ANSWER[lang] });
            return route.fulfill({ headers: cors, json: { usage } });
        }
        return route.fulfill({ status: 404, headers: cors, json: {} });
    });
};

const newPhone = async (browser: Browser, lang: Lang, state: State | null, device: Device = 'phone') => {
    const context = await browser.newContext({
        viewport: view(device), deviceScaleFactor: DEVICES[device].scale, isMobile: true, hasTouch: true, locale: LOCALES[lang], colorScheme: 'dark',
        baseURL: 'http://localhost:4321',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(([s]) => {
        localStorage.setItem('fitness-life:guide-seen', '1');
        localStorage.setItem('fitness-life:ai-consent', '1');
        localStorage.setItem('fitness-life:workout-view', 'guided');
        localStorage.setItem('fitness-life:featured-invite:reto21', '1');
        localStorage.setItem('fitness-life:premium-free-until', 'none');
        if (s && !localStorage.getItem('fitness-life:seeded')) {
            localStorage.setItem('fitness-life:v1', s);
            localStorage.setItem('fitness-life:seeded', '1');
        }
    }, [state ? JSON.stringify(state) : null]);
    await mockBackend(page, lang);
    return page;
};

// Onboarding once (in Spanish): the plan the app makes, as the base of the data.
const basePlan = async (browser: Browser): Promise<State> => {
    const page = await newPhone(browser, 'es', null);
    await page.goto('/');
    await page.getByRole('button', { name: 'Empezar gratis' }).click();
    await page.getByLabel('¿Cómo te llamas? (opcional)').fill('Sebas');
    await page.getByRole('radio', { name: /Ganar músculo/ }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: 'Hombre' }).click();
    await page.getByLabel('Edad').fill('29');
    await page.getByLabel('Peso actual').fill('80');
    await page.getByLabel('Altura').fill('178');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: /Intermedio/ }).click();
    await page.getByRole('radio', { name: '3', exact: true }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: /Gimnasio/ }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: 'Mantener' }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('button', { name: 'Empezar con este plan' }).click();
    await page.getByRole('button', { name: 'Ahora no' }).click();
    await expect(page.getByRole('link', { name: 'Inicio', exact: true })).toBeVisible();
    const state = JSON.parse((await page.evaluate(() => localStorage.getItem('fitness-life:v1')))!);
    await page.context().close();
    return state;
};

const settle = async (page: Page) => {
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    // Images in view, loaded.
    await page.waitForFunction(() => [...document.images].every(i => i.complete), undefined, { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(700);
};

const snap = async (page: Page, lang: Lang, shot: ShotId, device: Device) => {
    await settle(page);
    mkdirSync(rawDir(lang, device), { recursive: true });
    await page.screenshot({ path: path.join(rawDir(lang, device), `${shot}.png`), animations: 'disabled', caret: 'hide' });
};

const go = async (page: Page, to: string) => {
    await page.goto(`/#${to}`);
    await page.waitForTimeout(300);
};

// What each screenshot shows. `page` starts on the home screen.
const SCENES: Record<ShotId, (page: Page, lang: Lang, state: State) => Promise<void>> = {
    'foto-ia': async page => {
        await go(page, '/nutricion');
        await page.locator('button').filter({ has: page.locator('svg.lucide-camera') }).first().click();
        const dialog = page.getByRole('dialog');
        const chooser = page.waitForEvent('filechooser');
        await dialog.locator('button').filter({ has: page.locator('svg.lucide-image') }).first().click();
        await (await chooser).setFiles(path.join(import.meta.dirname, 'fixtures', 'store-meal.jpg'));
        await dialog.locator('img[src^="blob:"]').waitFor();
        await dialog.locator('button.btn-primary').last().click();
        await dialog.getByText('248').first().waitFor();
    },
    inicio: async page => { await go(page, '/'); },
    guiado: async page => {
        await go(page, '/');
        await page.locator('button').filter({ has: page.locator('svg.lucide-play') }).first().click();
        await page.waitForURL(/entreno/);
        await page.locator('button').filter({ has: page.locator('svg.lucide-play') }).last().click();
        // Skip the "get ready" countdown (the clock is stopped).
        await page.locator('button.bg-snow.rounded-full').click();
        await page.waitForTimeout(800);
    },
    'entreno-guardado': async (page, _l, state) => { await go(page, `/sesion/${state.sessions[0].id}?nuevo=1`); },
    progreso: async page => { await go(page, '/progreso'); },
    nutricion: async page => { await go(page, '/nutricion'); },
    retos: async page => { await go(page, '/retos'); },
    entrenador: async page => { await go(page, '/entrenador'); },
    insignias: async page => { await go(page, '/logros'); },
    'como-se-hace': async (page, _l, state) => { await go(page, `/ejercicios/${state.routines[0].exercises[0].exerciseId}`); },
};

// SHOT_FRAMES=app-store-ipad makes only those images (and only their screens).
const ONLY = process.env.SHOT_FRAMES?.split(',');
const FRAMES_TO_MAKE = FRAMES.filter(f => !ONLY || ONLY.includes(f.name));
const DEVICES_NEEDED = [...new Set(FRAMES_TO_MAKE.map(deviceOf))];

test('raw screens from the app', async ({ browser }) => {
    const base = await basePlan(browser);
    for (const lang of LANGS) {
        n = 0;
        const state = seed(base, lang);
        for (const device of DEVICES_NEEDED) {
            const shots = new Set(FRAMES.filter(f => deviceOf(f) === device && (!f.langs || f.langs.includes(lang))).flatMap(f => f.shots));
            for (const shot of SHOTS) {
                if (!shots.has(shot)) continue;
                const page = await newPhone(browser, lang, state, device);
                await page.goto('/');
                await expect(page.getByRole('link', { name: /./ }).first()).toBeVisible();
                await SCENES[shot](page, lang, state);
                await snap(page, lang, shot, device);
                await page.context().close();
            }
        }
    }
});

// --------------------------------------------------------------- composition

const dataUrl = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const font = (weight: number) => dataUrl(path.join(import.meta.dirname, '..', 'node_modules', '@fontsource', 'barlow-condensed', 'files', `barlow-condensed-latin-${weight}-normal.woff2`)).replace('image/png', 'font/woff2');

const frameHtml = (frame: Frame, shot: string, title: string, sub: string, index: number) => {
    const { screen: SCREEN, status: STATUS, home: HOME } = DEVICES[deviceOf(frame)];
    const tablet = deviceOf(frame) === 'tablet';
    // Sizes inside the device, in % of its width: the phone's, scaled to the screen.
    const k = 430 / SCREEN.width;
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@font-face { font-family: Display; font-weight: 800; src: url(${font(800)}) format('woff2'); }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${frame.css.width}px; height: ${frame.css.height}px; overflow: hidden; }
body { background: #0d0d0f; color: #fff; font-family: -apple-system, 'Inter', 'Segoe UI', Roboto, sans-serif; position: relative; }
.glow { position: absolute; border-radius: 50%; filter: blur(60px); }
.g1 { width: 70%; height: 30%; left: -20%; top: -8%; background: rgba(249,115,22,.45); }
.g2 { width: 60%; height: 28%; right: -25%; bottom: -6%; background: rgba(234,88,12,.25); }
.layout { position: absolute; inset: 0; display: flex; ${frame.landscape ? 'flex-direction: row; align-items: center; justify-content: center; gap: 70px; padding: 0 60px;' : 'flex-direction: column; align-items: center;'} }
.copy { ${frame.landscape ? 'width: 520px;' : `text-align: center; padding: ${frame.copyTop}px 22px 0;`} }
.brand { display: inline-flex; align-items: center; gap: 8px; font: 800 ${frame.brand}px Display; letter-spacing: .08em; text-transform: uppercase; color: #f97316; }
.brand i { width: ${frame.brand * 0.45}px; height: ${frame.brand * 0.45}px; border-radius: 50%; background: #f97316; display: inline-block; }
h1 { font: 800 ${frame.title}px/0.95 Display; text-transform: uppercase; letter-spacing: .005em; margin-top: 10px; }
h1 b { color: #f97316; font-weight: 800; }
p { font-size: ${frame.sub}px; color: rgba(255,255,255,.7); margin-top: 12px; line-height: 1.3; }
.phone { position: relative; width: ${frame.phone}px; aspect-ratio: ${SCREEN.width + 24} / ${SCREEN.height + 24}; border-radius: ${frame.phone * (tablet ? 0.045 : 0.14)}px; padding: ${frame.phone * (tablet ? 0.018 : 0.028)}px;
  background: linear-gradient(145deg, #3a3a40, #16161a 40%, #2a2a30); box-shadow: 0 30px 80px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.08) inset, 0 0 120px rgba(249,115,22,.18); container-type: inline-size; ${frame.landscape ? '' : `margin-top: ${frame.phoneTop}px;`} }
.screen { position: relative; width: 100%; height: 100%; border-radius: ${tablet ? 3 : 12}cqw; overflow: hidden; background: var(--top); display: flex; flex-direction: column; }
.status, .home { flex: none; position: relative; }
.status { height: ${(STATUS / SCREEN.height) * 100}%; background: var(--top); display: flex; align-items: center; justify-content: space-between; padding: 0 ${tablet ? 4 : 9}%; font-weight: 600; font-size: ${4.4 * k}cqw; color: #fff; }
.icons svg { height: ${2.9 * k}cqw; width: auto; }
.island { ${tablet ? 'display: none;' : ''} position: absolute; left: 50%; top: 22%; width: 30%; height: 56%; background: #000; border-radius: 999px; transform: translateX(-50%); }
.icons { display: flex; gap: ${1.3 * k}cqw; align-items: center; }
.app { flex: 1; min-height: 0; background: url(${shot}) top / 100% auto no-repeat; }
.home { height: ${(HOME / SCREEN.height) * 100}%; background: var(--bottom); }
.home::after { content: ''; position: absolute; left: 50%; bottom: 26%; width: 36%; height: 14%; max-height: 6px; transform: translateX(-50%); background: rgba(255,255,255,.75); border-radius: 9px; }
</style></head><body>
<div class="glow g1"></div><div class="glow g2"></div>
<div class="layout">
  <div class="copy">${index === 0 ? '<div class="brand"><i></i>Fitness Life</div>' : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
  <div class="phone"><div class="screen">
    <div class="status"><span>9:41</span><span class="island"></span><span class="icons">
      <svg width="18" height="12" viewBox="0 0 18 12" fill="#fff"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
      <svg width="16" height="12" viewBox="0 0 16 12" fill="#fff"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.3-1.3A10.6 10.6 0 0 0 8 .4 10.6 10.6 0 0 0 .5 3.4l1.3 1.3A8.8 8.8 0 0 1 8 2.2Zm0 3.6c1.4 0 2.7.5 3.6 1.4l1.3-1.3A6.9 6.9 0 0 0 8 4a6.9 6.9 0 0 0-4.9 1.9l1.3 1.3A5.1 5.1 0 0 1 8 5.8Zm0 3.6c.5 0 .9.2 1.1.5L8 11.2 6.9 9.9c.2-.3.6-.5 1.1-.5Z"/></svg>
      <svg width="26" height="12" viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="rgba(255,255,255,.5)"/><rect x="2" y="2" width="19" height="8" rx="2" fill="#fff"/><rect x="23.5" y="4" width="1.8" height="4" rx=".9" fill="rgba(255,255,255,.5)"/></svg>
    </span></div>
    <div class="app"></div>
    <div class="home"></div>
  </div></div>
</div></body></html>`;
};

// The colour at the top and bottom of a screen, to continue it under the
// status bar and the home bar.
const edgeColours = async (page: Page, shot: string) => page.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const at = (y: number) => {
        const d = ctx.getImageData(Math.floor(img.width / 2), y, 1, 1).data;
        return `rgb(${d[0]},${d[1]},${d[2]})`;
    };
    // Left edge avoids text in the middle of the header.
    const left = (y: number) => {
        const d = ctx.getImageData(4, y, 1, 1).data;
        return `rgb(${d[0]},${d[1]},${d[2]})`;
    };
    return { top: left(2), bottom: at(img.height - 2) };
}, shot);

test('compose the store images', async ({ browser }) => {
    for (const lang of LANGS) {
        for (const frame of FRAMES_TO_MAKE) {
            if (frame.langs && !frame.langs.includes(lang)) continue;
            const page = await browser.newPage({ viewport: frame.css, deviceScaleFactor: frame.scale, isMobile: false, hasTouch: false });
            for (const [i, shot] of frame.shots.entries()) {
                const raw = dataUrl(path.join(rawDir(lang, deviceOf(frame)), `${shot}.png`));
                const [title, sub] = HEADLINES[lang][shot];
                await page.setContent(frameHtml(frame, raw, title, frame.noSub ? '' : sub, i));
                const { top, bottom } = await edgeColours(page, raw);
                await page.evaluate(([t, b]) => { document.body.style.setProperty('--top', t); document.body.style.setProperty('--bottom', b); }, [top, bottom]);
                await page.evaluate(() => document.fonts.ready);
                // The phone fits under the headline, however many lines it takes.
                if (!frame.landscape) {
                    await page.evaluate(([max, gap, bottom]) => {
                        const copy = document.querySelector('.copy')!.getBoundingClientRect();
                        const phone = document.querySelector<HTMLElement>('.phone')!;
                        const ratio = phone.offsetWidth / phone.offsetHeight;
                        const height = window.innerHeight - copy.bottom - gap - bottom;
                        phone.style.width = `${Math.min(max, height * ratio)}px`;
                    }, [frame.phone, frame.phoneTop, frame.bottom]);
                }
                const out = path.join(ROOT, frame.file(lang, i, shot));
                mkdirSync(path.dirname(out), { recursive: true });
                const buf = await page.screenshot({ type: frame.format === 'jpg' ? 'jpeg' : 'png', quality: frame.format === 'jpg' ? 82 : undefined });
                writeFileSync(out, buf);
            }
            await page.close();
        }
    }
});
