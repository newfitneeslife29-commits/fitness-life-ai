import { expect, test, type Browser, type CDPSession, type Page } from '@playwright/test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COACH_CHAT } from './store-shots.copy';

// Raw material for the Premium promo video and photos, from the real app in
// English (or Spanish, PROMO_LANG=es) with sample data and the free Premium promotion on: for each scene
// a screen recording (frames with their times) and a still of its last frame.
// Not part of the test suite (it isn't a .spec): see store/promo/README.md.

const OUT = process.env.PROMO_OUT ?? path.join(os.tmpdir(), 'fitness-life-promo');
const ONLY = process.env.PROMO_SCENES?.split(',');
// PROMO_SLOW=2 plays the scenes (waits, scrolls, typing and CSS animations) at half speed
// and records sharp screenshots instead of the screencast, whose frames are only 430 px
// wide; the frame times are divided back so the recording plays at normal speed.
const SLOW = Number(process.env.PROMO_SLOW ?? 1);
const DPR = Number(process.env.PROMO_DPR ?? 3);
// A Monday in the January challenge, at the classic 9:41.
const NOW = new Date('2027-01-11T09:41:00');
const SCREEN = { width: 430, height: 932 - 54 - 34 }; // iPhone 6.9" minus status and home bars

test.describe.configure({ mode: 'serial' });
test.setTimeout(20 * 60_000);

type State = Record<string, any>;
const day = (offset: number, h = 9, m = 0) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + offset, h, m);
const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let n = 0;
const id = (p: string) => `${p}-${++n}`;

// PROMO_LANG: 'en' (default) or 'es'.
const LANG = process.env.PROMO_LANG === 'es' ? 'es' : 'en';
const COPY = {
    en: {
        locale: 'en-US',
        mealDays: [
            ['Greek yogurt with berries and granola', 'Grilled chicken, rice and broccoli', 'Salmon with sweet potato and greens'],
            ['Oats with banana and whey', 'Turkey wrap with avocado', 'Lean beef stir-fry with rice'],
            ['Egg scramble with toast', 'Tuna poke bowl', 'Chicken fajitas with peppers'],
            ['Protein pancakes with berries', 'Chicken Caesar salad', 'Shrimp pasta with tomato'],
            ['Overnight oats with peanut butter', 'Beef burrito bowl', 'Baked cod with potatoes'],
            ['Avocado toast with eggs', 'Grilled chicken quinoa bowl', 'Homemade turkey burger'],
            ['Smoothie bowl with whey', 'Steak with roasted vegetables', 'Chicken curry with rice'],
        ],
        foods: [
            ['200 g Greek yogurt', '80 g berries', '40 g granola'],
            ['150 g chicken breast', '1 cup rice', '1 cup broccoli'],
            ['150 g salmon', '200 g sweet potato', 'Mixed greens'],
        ],
        snack: ['Protein shake and an apple', ['1 scoop whey', '1 apple']] as [string, string[]],
        plan: ['Lean muscle plan', 'Cook the rice for three days on Sunday.'],
        photo: {
            name: 'Grilled chicken with rice', note: 'I assumed about 150 g of chicken.', items: [
                { name: 'Grilled chicken breast', grams: 150, kcal: 248, protein: 46, carbs: 0, fat: 5 },
                { name: 'Turmeric rice', grams: 160, kcal: 210, protein: 4, carbs: 45, fat: 2 },
                { name: 'Sautéed kale', grams: 60, kcal: 45, protein: 2, carbs: 5, fat: 2 }],
        },
        coachQuestion: 'What should I eat after training?',
        coachAnswer: 'Great choice for after training: 150 g grilled chicken, 1 cup of rice and veggies gives you about 45 g of protein and 600 kcal. You still have 1,350 kcal and 98 g of protein left today. 💪',
        coachSeen: /45 g of protein/,
        trainerSeen: /72\.5 kg/,
        routineAsk: 'Create routine with AI', routineWish: '40 minutes of legs and glutes, easy on the knees', routineCreate: 'Create routine',
        routineName: 'Legs & glutes, knee-friendly', routineNote: 'Hip-dominant moves and controlled range so your knees stay happy.',
        askTrainer: 'Ask your trainer…', askCoach: 'Type your question', days: 'Days of the week', fasting: 'Intermittent fasting', lastWeek: 'Last week',
    },
    es: {
        locale: 'es-ES',
        mealDays: [
            ['Yogur griego con frutos rojos y granola', 'Pollo a la plancha con arroz y brócoli', 'Salmón con camote y ensalada'],
            ['Avena con plátano y proteína', 'Wrap de pavo con aguacate', 'Salteado de res con arroz'],
            ['Huevos revueltos con pan integral', 'Bowl de atún', 'Fajitas de pollo con pimientos'],
            ['Panqueques de proteína con fresas', 'Ensalada César con pollo', 'Pasta con camarones y tomate'],
            ['Avena nocturna con crema de maní', 'Bowl de burrito de res', 'Pescado al horno con papas'],
            ['Tostada de aguacate con huevo', 'Bowl de quinoa con pollo', 'Hamburguesa casera de pavo'],
            ['Bowl de batido con proteína', 'Bistec con verduras asadas', 'Pollo al curry con arroz'],
        ],
        foods: [
            ['200 g de yogur griego', '80 g de frutos rojos', '40 g de granola'],
            ['150 g de pechuga de pollo', '1 taza de arroz', '1 taza de brócoli'],
            ['150 g de salmón', '200 g de camote', 'Ensalada verde'],
        ],
        snack: ['Batido de proteína y una manzana', ['1 scoop de proteína', '1 manzana']] as [string, string[]],
        plan: ['Plan para ganar músculo', 'Cocina el arroz de tres días el domingo.'],
        photo: {
            name: 'Pollo a la plancha con arroz', note: 'Calculé unos 150 g de pollo.', items: [
                { name: 'Pechuga de pollo a la plancha', grams: 150, kcal: 248, protein: 46, carbs: 0, fat: 5 },
                { name: 'Arroz con cúrcuma', grams: 160, kcal: 210, protein: 4, carbs: 45, fat: 2 },
                { name: 'Col rizada salteada', grams: 60, kcal: 45, protein: 2, carbs: 5, fat: 2 }],
        },
        coachQuestion: '¿Qué como después de entrenar?',
        coachAnswer: 'Buena elección para después de entrenar: 150 g de pollo a la plancha, 1 taza de arroz y verduras te dan unos 45 g de proteína y 600 kcal. Hoy todavía te quedan 1.350 kcal y 98 g de proteína. 💪',
        coachSeen: /45 g de proteína/,
        trainerSeen: /72,5 kg/,
        routineAsk: 'Crear rutina con IA', routineWish: '40 minutos de piernas y glúteos, suave con las rodillas', routineCreate: 'Crear rutina',
        routineName: 'Piernas y glúteos, cuidando rodillas', routineNote: 'Ejercicios de cadera y rango controlado para cuidar tus rodillas.',
        askTrainer: 'Pregúntale a tu entrenador…', askCoach: 'Escribe tu pregunta', days: 'Días de la semana', fasting: 'Ayuno intermitente', lastWeek: 'Semana pasada',
    },
}[LANG];
const MEAL_DAYS = COPY.mealDays;
const FOODS = COPY.foods;

const seed = (base: State): State => {
    const s = structuredClone(base);
    s.lang = LANG;
    s.theme = 'dark';
    s.profile.name = 'Alex';
    const routines: State[] = s.plan.routineIds.map((rid: string) => s.routines.find((r: State) => r.id === rid));
    const sessions: State[] = [];
    let k = 0;
    for (let week = 5; week >= 0; week--) {
        for (const dow of [0, 2, 4]) {
            const offset = -week * 7 + dow;
            if (offset >= 0) continue;
            const r = routines[k % routines.length];
            const progress = 5 - week + dow / 7;
            const start = day(offset, 18, 30);
            const sets: State[] = [];
            let t = start.getTime();
            r.exercises.forEach((e: State, ei: number) => {
                const kg = Math.round(([60, 50, 40, 30, 20, 15][ei] ?? 15) + progress * 2.5);
                for (let i = 0; i < e.sets; i++) {
                    t += (e.restSec + 40) * 1000;
                    sets.push({ id: id('set'), exerciseId: e.exerciseId, setIndex: i, weightKg: Math.round(kg / 2.5) * 2.5, reps: e.repMax - (i === e.sets - 1 ? 2 : 0), completedAt: new Date(t).toISOString() });
                }
            });
            sessions.push({ id: id('s'), routineId: r.id, routineName: r.name, dayKey: r.dayKey, startedAt: start.toISOString(), endedAt: new Date(t + 60_000).toISOString(), sets, activeSec: 1500, restSec: 1300 });
            k++;
        }
    }
    s.sessions = sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    s.plan.nextIndex = k % routines.length;
    s.activeDays = Array.from({ length: 23 }, (_, i) => local(day(i - 22)));
    s.steps = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [local(day(i - 13)), i === 13 ? 6840 : 7000 + ((i * 1733) % 5200)]));
    s.stepsFrom = local(day(-40));
    s.water = { ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [local(day(i - 14)), i % 4 === 1 ? 1800 : 3600])), [local(NOW)]: 1250 };
    s.bodyWeights = Array.from({ length: 8 }, (_, i) => ({ id: id('w'), date: day(-i * 5, 7).toISOString(), weightKg: Math.round((78.2 + i * 0.35) * 10) / 10 }));
    s.meals = [
        { id: id('m'), date: day(0, 8, 10).toISOString(), name: MEAL_DAYS[0][0], source: 'manual', kcal: 430, protein: 32, carbs: 52, fat: 10 },
    ];
    s.challenges = [{ id: 'reto21', joinedAt: day(-10, 20).toISOString() }];
    s.seenAchievements = [];
    s.trainerChat = [];
    s.coachChat = [];
    s.profile.createdAt = day(-40).toISOString();
    s.authPrompted = true;
    // Premium through the free promotion, not a purchase.
    s.premium = null;
    s.mealPlan = {
        id: 'plan-1', name: COPY.plan[0], note: COPY.plan[1], request: '', createdAt: day(-1, 20).toISOString(),
        days: MEAL_DAYS.map(names => ({
            meals: [
                { slot: 'desayuno', time: '07:30', name: names[0], foods: FOODS[0], kcal: 520, protein: 34, carbs: 58, fat: 14 },
                { slot: 'almuerzo', time: '13:00', name: names[1], foods: FOODS[1], kcal: 720, protein: 52, carbs: 80, fat: 16 },
                { slot: 'merienda', time: '17:00', name: COPY.snack[0], foods: COPY.snack[1], kcal: 230, protein: 25, carbs: 28, fat: 2 },
                { slot: 'cena', time: '20:00', name: names[2], foods: FOODS[2], kcal: 640, protein: 45, carbs: 55, fat: 22 },
            ],
        })),
    };
    s.fasting = {
        hours: 16, startedAt: day(-1, 20, 30).toISOString(),
        history: [1, 2, 3, 4].map(i => ({ start: day(-1 - i, 20).toISOString(), end: day(-i, 12, 10).toISOString(), hours: 16.2 })),
    };
    return s;
};

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const PHOTO_ANSWER = COPY.photo;
const COACH_ANSWER = COPY.coachAnswer;

const mockBackend = async (page: Page) => {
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
        if (url.includes('/rest/v1/app_config')) return route.fulfill({ headers: cors, json: [{ value: '2027-01-16T04:59:59Z' }] });
        if (url.includes('/functions/v1/nutrition-coach')) {
            const body = req.postDataJSON();
            const usage = { used: 4, limit: 300, premium: true, promo: true };
            if (body.action === 'status') return route.fulfill({ headers: cors, json: { usage } });
            // Like the real thing: a moment to think.
            await new Promise(r => setTimeout(r, 1400 * SLOW));
            if (body.action === 'photo' || body.action === 'estimate') return route.fulfill({ headers: cors, json: { ...PHOTO_ANSWER, usage } });
            if (body.action === 'routine') {
                const catalog: { id: string; name: string; muscle: string }[] = body.exercises ?? [];
                const legs = catalog.filter(e => /glute|hip|leg|quad|ham|glúte|pierna|cadera|isquio|cuádr/i.test(`${e.muscle} ${e.name}`));
                const pick = (legs.length >= 5 ? legs : catalog).slice(0, 5);
                return route.fulfill({
                    headers: cors, json: {
                        name: COPY.routineName, note: COPY.routineNote, usage,
                        exercises: pick.map((e, i) => ({ exerciseId: e.id, sets: i < 2 ? 4 : 3, repMin: 8, repMax: 12, restSec: i < 2 ? 90 : 60 })),
                    },
                });
            }
            if (body.action === 'trainer') return route.fulfill({ headers: cors, json: { text: COACH_CHAT[LANG][1], usage } });
            return route.fulfill({ headers: cors, json: { text: COACH_ANSWER, usage } });
        }
        return route.fulfill({ status: 404, headers: cors, json: {} });
    });
};

const newPhone = async (browser: Browser, state: State | null, lang = COPY.locale) => {
    const context = await browser.newContext({
        viewport: SCREEN, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, locale: lang, colorScheme: 'dark', baseURL: 'http://localhost:4321',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(([s]) => {
        localStorage.setItem('fitness-life:guide-seen', '1');
        localStorage.setItem('fitness-life:ai-consent', '1');
        localStorage.setItem('fitness-life:workout-view', 'guided');
        localStorage.setItem('fitness-life:featured-invite:reto21', '1');
        localStorage.setItem('fitness-life:premium-free-until', '2027-01-16T04:59:59Z');
        if (s && !localStorage.getItem('fitness-life:seeded')) {
            localStorage.setItem('fitness-life:v1', s);
            localStorage.setItem('fitness-life:seeded', '1');
        }
    }, [state ? JSON.stringify(state) : null]);
    await mockBackend(page);
    return page;
};

const basePlan = async (browser: Browser): Promise<State> => {
    const page = await newPhone(browser, null, 'es-ES');
    await page.goto('/');
    await page.getByRole('button', { name: 'Empezar gratis' }).click();
    await page.getByLabel('¿Cómo te llamas? (opcional)').fill('Alex');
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

// ------------------------------------------------------------- the recording

interface Recorder { cdp: CDPSession; frames: { file: string; t: number }[]; dir: string; stop?: () => Promise<void> }

const startRecording = async (page: Page, scene: string): Promise<Recorder> => {
    const dir = path.join(OUT, 'frames', scene);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const rec: Recorder = { cdp, frames: [], dir };
    if (SLOW > 1) {
        // Screenshots as fast as they come, with the page slowed down so there are enough.
        await cdp.send('Animation.enable');
        await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
        let on = true;
        const loop = (async () => {
            while (on) {
                const t = Date.now() / 1000;
                const buf = await page.screenshot({ type: 'jpeg', quality: 90, caret: 'initial' }).catch(() => null);
                if (!buf) continue;
                const file = `${String(rec.frames.length).padStart(5, '0')}.jpg`;
                writeFileSync(path.join(dir, file), buf);
                rec.frames.push({ file, t });
            }
        })();
        rec.stop = async () => { on = false; await loop; };
        return rec;
    }
    cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
        const file = `${String(rec.frames.length).padStart(5, '0')}.jpg`;
        writeFileSync(path.join(dir, file), Buffer.from(data, 'base64'));
        rec.frames.push({ file, t: metadata.timestamp ?? Date.now() / 1000 });
        await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: SCREEN.width * 3, maxHeight: SCREEN.height * 3, everyNthFrame: 1 });
    return rec;
};

// Frames with how long each one stays (an ffmpeg concat list).
// The screencast's clock isn't the page's, so the last frame just stays 0.8 s.
const stopRecording = async (rec: Recorder) => {
    if (rec.stop) await rec.stop(); else await rec.cdp.send('Page.stopScreencast').catch(() => {});
    const lines = ['ffconcat version 1.0'];
    rec.frames.forEach((f, i) => {
        const next = rec.frames[i + 1]?.t;
        lines.push(`file '${f.file}'`, `duration ${(next === undefined ? 0.8 : Math.max(0.001, (next - f.t) / SLOW)).toFixed(4)}`);
    });
    if (rec.frames.length) lines.push(`file '${rec.frames.at(-1)!.file}'`);
    writeFileSync(path.join(rec.dir, 'list.txt'), `${lines.join('\n')}\n`);
};

const settle = async (page: Page) => {
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(i => i.complete), undefined, { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(500);
};

const scroll = async (page: Page, by: number, ms = 900) => {
    await page.evaluate(([by, ms]) => new Promise<void>(done => {
        const from = window.scrollY;
        const t0 = performance.now();
        const step = (t: number) => {
            const k = Math.min(1, (t - t0) / ms);
            const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
            window.scrollTo(0, from + by * e);
            if (k < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
    }), [by, ms * SLOW] as const);
};

const typeSlowly = async (page: Page, label: string, text: string) => {
    const box = page.getByLabel(label);
    await box.click();
    await box.pressSequentially(text, { delay: 45 * SLOW });
};

// Each scene: `prepare` gets to the screen (not recorded), `act` is recorded.
interface Scene { prepare: (page: Page, state: State) => Promise<void>; act: (page: Page) => Promise<void> }
const go = async (page: Page, to: string) => { await page.goto(`/#${to}`); await settle(page); };
const wait = (page: Page, ms: number) => page.waitForTimeout(ms * SLOW);

const SCENES: Record<string, Scene> = {
    home: {
        prepare: async page => { await go(page, '/'); },
        act: async page => { await wait(page, 900); await scroll(page, 70, 900); await wait(page, 900); },
    },
    premium: {
        prepare: async page => { await go(page, '/premium'); },
        act: async page => { await wait(page, 600); await scroll(page, 520, 1400); await wait(page, 800); },
    },
    photo: {
        prepare: async page => { await go(page, '/nutricion'); },
        act: async page => {
            await page.locator('button').filter({ has: page.locator('svg.lucide-camera') }).first().click();
            const dialog = page.getByRole('dialog');
            const chooser = page.waitForEvent('filechooser');
            await dialog.locator('button').filter({ has: page.locator('svg.lucide-image') }).first().click();
            await (await chooser).setFiles(path.join(import.meta.dirname, 'fixtures', 'store-meal.jpg'));
            await dialog.locator('img[src^="blob:"]').waitFor();
            await wait(page, 400);
            await dialog.locator('button.btn-primary').last().click();
            await dialog.getByText('248').first().waitFor();
            await wait(page, 1300);
        },
    },
    trainer: {
        prepare: async page => { await go(page, '/entrenador'); },
        act: async page => {
            await typeSlowly(page, COPY.askTrainer, COACH_CHAT[LANG][0]);
            await page.keyboard.press('Enter');
            await page.getByText(COPY.trainerSeen).first().waitFor({ timeout: 15_000 });
            await wait(page, 1500);
        },
    },
    coach: {
        prepare: async page => { await go(page, '/nutricion'); await page.getByLabel(COPY.askCoach).scrollIntoViewIfNeeded(); await scroll(page, 140, 10); },
        act: async page => {
            await typeSlowly(page, COPY.askCoach, COPY.coachQuestion);
            await page.keyboard.press('Enter');
            await page.getByText(COPY.coachSeen).first().waitFor({ timeout: 15_000 });
            await page.getByText(COPY.coachSeen).first().scrollIntoViewIfNeeded();
            await wait(page, 1500);
        },
    },
    mealplan: {
        prepare: async page => {
            await go(page, '/nutricion');
            await page.getByRole('tablist', { name: COPY.days }).evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 230));
            await wait(page, 300);
        },
        act: async page => {
            await wait(page, 600);
            const tabs = page.getByRole('tablist', { name: COPY.days }).getByRole('tab');
            for (const i of [2, 3, 4]) { await tabs.nth(i).click(); await wait(page, 550); }
            await scroll(page, 260, 900);
            await wait(page, 500);
        },
    },
    shopping: {
        prepare: async page => { await go(page, '/nutricion/compras'); },
        act: async page => {
            await wait(page, 500);
            const boxes = page.getByRole('checkbox');
            for (const i of [0, 1, 2, 4]) { await boxes.nth(i).click().catch(() => {}); await wait(page, 380); }
            await scroll(page, 240, 900);
            await wait(page, 400);
        },
    },
    fasting: {
        prepare: async page => { await go(page, '/nutricion'); await page.getByText(COPY.fasting).first().scrollIntoViewIfNeeded(); await scroll(page, 160, 10); },
        act: async page => { await wait(page, 700); await scroll(page, 200, 1200); await wait(page, 900); },
    },
    guided: {
        prepare: async page => {
            await go(page, '/');
            await page.locator('button').filter({ has: page.locator('svg.lucide-play') }).first().click();
            await page.waitForURL(/entreno/);
            await settle(page);
        },
        act: async page => {
            await wait(page, 500);
            await page.locator('button').filter({ has: page.locator('svg.lucide-play') }).last().click();
            await wait(page, 700);
            await page.locator('button.bg-snow.rounded-full').click().catch(() => {});
            await wait(page, 1800);
        },
    },
    programs: {
        prepare: async page => { await go(page, '/programas'); },
        act: async page => { await wait(page, 500); await scroll(page, 700, 1700); await wait(page, 600); },
    },
    weekly: {
        prepare: async page => { await go(page, '/resumen'); },
        act: async page => {
            await wait(page, 500);
            await page.getByRole('radio', { name: COPY.lastWeek }).click();
            await wait(page, 900);
            await scroll(page, 360, 1300);
            await wait(page, 700);
        },
    },
    airoutine: {
        prepare: async page => { await go(page, '/entrenador'); },
        act: async page => {
            await wait(page, 500);
            await page.getByRole('button', { name: new RegExp(COPY.routineAsk) }).first().click();
            await wait(page, 700);
            const box = page.locator('#routine-request');
            await box.click();
            await box.pressSequentially(COPY.routineWish, { delay: 40 * SLOW });
            await wait(page, 300);
            await page.getByRole('button', { name: COPY.routineCreate, exact: true }).click();
            await page.getByText(COPY.routineName).first().waitFor({ timeout: 20_000 });
            await wait(page, 900);
            await page.getByRole('dialog').evaluate(d => { const s = [...d.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible'); s?.scrollBy({ top: 260, behavior: 'smooth' }); });
            await wait(page, 1400);
        },
    },
    progress: {
        prepare: async page => { await go(page, '/progreso'); },
        act: async page => { await wait(page, 600); await scroll(page, 650, 1800); await wait(page, 800); },
    },
    exercise: {
        prepare: async (page, state) => { await go(page, `/ejercicios/${state.routines.find((r: State) => r.id === state.plan.routineIds[0]).exercises[0].exerciseId}`); await wait(page, 1500); },
        act: async page => { await wait(page, 1200); await scroll(page, 380, 1300); await wait(page, 900); },
    },
    challenges: {
        prepare: async page => { await go(page, '/retos'); },
        act: async page => { await wait(page, 600); await scroll(page, 520, 1500); await wait(page, 700); },
    },
    achievements: {
        prepare: async page => { await go(page, '/logros'); },
        act: async page => { await wait(page, 600); await scroll(page, 420, 1400); await wait(page, 700); },
    },
    activity: {
        prepare: async page => { await go(page, '/actividad'); },
        act: async page => { await wait(page, 600); await scroll(page, 420, 1400); await wait(page, 700); },
    },
};

test('promo scenes from the app', async ({ browser }) => {
    const state = seed(await basePlan(browser));
    mkdirSync(path.join(OUT, 'stills'), { recursive: true });
    for (const [name, scene] of Object.entries(SCENES)) {
        if (ONLY && !ONLY.includes(name)) continue;
        const page = await newPhone(browser, state);
        await page.goto('/');
        await expect(page.getByRole('link', { name: /./ }).first()).toBeVisible();
        await scene.prepare(page, state);
        await page.screenshot({ path: path.join(OUT, 'stills', `${name}-start.png`), animations: 'disabled', caret: 'hide' });
        const rec = await startRecording(page, name);
        await page.waitForTimeout(300);
        await scene.act(page);
        await stopRecording(rec);
        await page.screenshot({ path: path.join(OUT, 'stills', `${name}.png`), animations: 'disabled', caret: 'hide' });
        await page.context().close();
    }
});
