// Renders the layers of the promo video and the promo photos with Chromium.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../app');
const require = createRequire(path.join(APP, 'package.json'));
const { chromium } = require('playwright');

// Where promo-media.ts wrote its stills and frames (PROMO_OUT).
const DIR = process.env.PROMO_OUT ?? path.join((await import('node:os')).tmpdir(), 'fitness-life-promo');
const FONTS = path.join(APP, 'node_modules/@fontsource/barlow-condensed/files');
const OUT = path.join(DIR, 'layers');
const PHOTOS = path.join(DIR, 'photos');
mkdirSync(OUT, { recursive: true });
mkdirSync(PHOTOS, { recursive: true });

const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const font = w => data(path.join(FONTS, `barlow-condensed-latin-${w}-normal.woff2`), 'font/woff2');
const LOGO = data(path.join(APP, 'public/icon-512.png'), 'image/png');
const still = name => data(path.join(DIR, 'stills', `${name}.png`), 'image/png');

// PROMO_LANG: 'en' (default) or 'es'. What each scene says (<b> = orange).
const LANG = process.env.PROMO_LANG === 'es' ? 'es' : 'en';
const T = {
    en: {
        scenes: [
            ['home', 'Every Premium feature. <b>Free.</b>', 'Until January 15 · No card needed'],
            ['photo', 'Snap your plate. <b>AI</b> counts it.', 'Calories, protein, carbs and fat in seconds'],
            ['trainer', 'Your <b>AI coach</b>, 24/7', 'Knows your plan and what to lift today'],
            ['mealplan', '<b>7-day</b> meal plan, built for you', 'Your calories, your goal, your times'],
            ['coach', 'AI nutrition <b>coach</b>', 'Ask what to eat. Get a real answer.'],
            ['shopping', 'Your shopping list, <b>done</b>', 'Every ingredient of your week, sorted'],
            ['fasting', 'Intermittent <b>fasting</b>', 'Your fast, your goal time, your streak'],
            ['guided', '<b>Hands-free</b> guided workouts', 'Weight, reps and rest, set by set'],
            ['programs', 'Premium <b>programs</b>', 'Strength, glutes and legs, upper body and more'],
            ['weekly', 'Your week, <b>summed up</b>', 'Workouts, volume, steps and water'],
        ],
        endFree: 'Premium free<br>until Jan 15', endNoCard: 'No card · No subscription', endDownload: 'Download it free',
        coverSub: 'Until January 15 · No card, no subscription', pill: 'Premium · Free until Jan 15',
        features: {
            photo: 'Calories, protein, carbs and fat in seconds', trainer: 'It knows your plan and what to lift today',
            mealplan: 'Your calories, your goal, your meal times', coach: 'Ask what to eat and get a real answer',
            shopping: 'Every ingredient of your week, sorted by aisle',
        },
    },
    es: {
        scenes: [
            ['home', 'Todo Premium. <b>Gratis.</b>', 'Hasta el 15 de enero · Sin tarjeta'],
            ['photo', 'Foto a tu plato.<br>La <b>IA</b> calcula.', 'Calorías, proteína, carbos y grasa en segundos'],
            ['trainer', 'Tu <b>entrenador IA</b>, 24/7', 'Conoce tu plan y cuánto levantar hoy'],
            ['mealplan', '<b>7 días</b> de comidas,<br>a tu medida', 'Tus calorías, tu meta, tus horarios'],
            ['coach', 'Tu <b>coach</b> de<br>nutrición IA', 'Pregunta qué comer. Recibe una respuesta real.'],
            ['shopping', 'Tu lista de compras, <b>lista</b>', 'Todos los ingredientes de tu semana'],
            ['fasting', 'Ayuno <b>intermitente</b>', 'Tu ayuno, tu meta, tu racha'],
            ['guided', 'Entrenos guiados <b>manos libres</b>', 'Peso, repeticiones y descanso, serie a serie'],
            ['programs', 'Programas <b>Premium</b>', 'Fuerza, glúteos y piernas, tren superior y más'],
            ['weekly', 'Tu semana, <b>resumida</b>', 'Entrenos, volumen, pasos y agua'],
        ],
        endFree: 'Premium gratis<br>hasta el 15 de enero', endNoCard: 'Sin tarjeta · Sin suscripción', endDownload: 'Descárgala gratis',
        coverSub: 'Hasta el 15 de enero · Sin tarjeta ni suscripción', pill: 'Premium · Gratis hasta el 15 de enero',
        features: {},
    },
}[LANG];
export const SCENES = T.scenes;
const sceneText = name => SCENES.find(s => s[0] === name);

const css = `
@font-face { font-family: Display; font-weight: 800; src: url(${font(800)}) format('woff2'); }
@font-face { font-family: Display; font-weight: 900; src: url(${font(900)}) format('woff2'); }
* { box-sizing: border-box; margin: 0; }
body { background: transparent; color: #fff; font-family: -apple-system, Inter, 'Segoe UI', Roboto, sans-serif; position: relative; overflow: hidden; }
.bg { position: absolute; inset: 0; background: radial-gradient(120% 70% at 50% 62%, #2a1408 0%, #120b07 45%, #0b0d10 80%); }
.glow { position: absolute; border-radius: 50%; filter: blur(90px); }
.grain { position: absolute; inset: 0; opacity: .06; background-image: repeating-radial-gradient(circle at 17% 32%, #fff 0 1px, transparent 1px 3px); mix-blend-mode: overlay; }
h1 { font: 900 var(--title)/0.92 Display; text-transform: uppercase; letter-spacing: .005em; text-align: center; }
h1 b { color: #F26B1D; font-weight: 900; }
.sub { text-align: center; color: rgba(255,255,255,.72); font-size: var(--sub); font-weight: 500; margin-top: 18px; letter-spacing: .01em; }
.brand { display: flex; align-items: center; justify-content: center; gap: 14px; font: 800 var(--brand) Display; letter-spacing: .14em; text-transform: uppercase; color: #fff; }
.brand img { width: calc(var(--brand) * 1.6); height: calc(var(--brand) * 1.6); border-radius: 22%; }
.phone { position: absolute; border-radius: calc(var(--pw) * .14); padding: calc(var(--pw) * .026);
  background: linear-gradient(145deg, #45454c, #17171b 38%, #2c2c32); box-shadow: 0 40px 90px rgba(0,0,0,.65), 0 0 0 2px rgba(255,255,255,.07) inset, 0 0 160px rgba(242,107,29,.28); }
.screen { position: relative; width: 100%; height: 100%; border-radius: calc(var(--pw) * .118); overflow: hidden; display: flex; flex-direction: column; background: #0b0d10; }
.status { flex: none; height: calc(100% * 54 / 932); display: flex; align-items: center; justify-content: space-between; padding: 0 9%; font-weight: 600; font-size: calc(var(--pw) * .041); position: relative; }
.island { position: absolute; left: 50%; top: 22%; width: 31%; height: 58%; background: #000; border-radius: 999px; transform: translateX(-50%); }
.icons { display: flex; gap: calc(var(--pw) * .012); align-items: center; }
.icons svg { height: calc(var(--pw) * .028); width: auto; }
.app { flex: 1; min-height: 0; background-size: 100% auto; background-position: top; background-repeat: no-repeat; }
.home { flex: none; height: calc(100% * 34 / 932); position: relative; }
.home::after { content: ''; position: absolute; left: 50%; bottom: 26%; width: 36%; height: 16%; transform: translateX(-50%); background: rgba(255,255,255,.8); border-radius: 9px; }
`;
const STATUS_ICONS = `<span class="icons">
<svg viewBox="0 0 18 12" fill="#fff"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
<svg viewBox="0 0 16 12" fill="#fff"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.3-1.3A10.6 10.6 0 0 0 8 .4 10.6 10.6 0 0 0 .5 3.4l1.3 1.3A8.8 8.8 0 0 1 8 2.2Zm0 3.6c1.4 0 2.7.5 3.6 1.4l1.3-1.3A6.9 6.9 0 0 0 8 4a6.9 6.9 0 0 0-4.9 1.9l1.3 1.3A5.1 5.1 0 0 1 8 5.8Zm0 3.6c.5 0 .9.2 1.1.5L8 11.2 6.9 9.9c.2-.3.6-.5 1.1-.5Z"/></svg>
<svg viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="rgba(255,255,255,.5)"/><rect x="2" y="2" width="19" height="8" rx="2" fill="#fff"/><rect x="23.5" y="4" width="1.8" height="4" rx=".9" fill="rgba(255,255,255,.5)"/></svg></span>`;
// A phone with the app screen `shot` (data url or '' for a hole), `w` px wide, its screen 430×932.
const phone = (shot, w, x, y, extra = '') => {
    const h = (w * 0.948) * (932 / 430) / 0.948 + w * 0.052 * (932 / 430) * 0; // placeholder, set by aspect-ratio below
    void h;
    return `<div class="phone" style="--pw:${w}px; width:${w}px; aspect-ratio: ${430 + 430 * 0.06} / ${932 + 430 * 0.06}; left:${x}px; top:${y}px; ${extra}">
<div class="screen"><div class="status"><span>9:41</span><span class="island"></span>${STATUS_ICONS}</div>
<div class="app" style="${shot ? `background-image:url(${shot})` : ''}"></div><div class="home"></div></div></div>`;
};
const page$ = async (browser, w, h) => browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const render = async (page, html, file, opts = {}) => {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="width:${opts.w}px;height:${opts.h}px">${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    // The status and home bars take the colours at the top and bottom of the screen.
    await page.evaluate(() => {
        for (const app of document.querySelectorAll('.app')) {
            const top = app.dataset.top, bottom = app.dataset.bottom;
            if (top) app.previousElementSibling.style.background = top;
            if (bottom) app.nextElementSibling.style.background = bottom;
        }
    });
    await page.screenshot({ path: file, omitBackground: !!opts.transparent, type: file.endsWith('.jpg') ? 'jpeg' : 'png', quality: file.endsWith('.jpg') ? 92 : undefined });
};

// The colour at the top and bottom edge of a still.
const edges = async (page, src) => page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const px = (x, y) => { const d = ctx.getImageData(x, y, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
    return { top: px(6, 2), bottom: px(img.width / 2, img.height - 2) };
}, src);
const withEdges = async (page, html, shots) => {
    let out = html;
    for (const s of shots) {
        const { top, bottom } = await edges(page, s);
        out = out.replace(`background-image:url(${s})"`, `background-image:url(${s})" data-top="${top}" data-bottom="${bottom}"`);
    }
    return out;
};

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

// ------------------------------------------------------------ video layers
{
    const W = 1080, H = 1920, PW = 540;
    const page = await page$(browser, W, H);
    const phoneX = (W - PW) / 2, phoneY = 640;
    // Background + empty phone, and where the app goes.
    await render(page, `<div class="bg"></div><div class="glow" style="width:900px;height:900px;left:90px;top:900px;background:rgba(242,107,29,.30)"></div>
        <div class="glow" style="width:600px;height:500px;left:-300px;top:-150px;background:rgba(242,107,29,.22)"></div><div class="grain"></div>
        ${phone('', PW, phoneX, phoneY)}`, path.join(OUT, 'bg.png'), { w: W, h: H });
    const rect = await page.evaluate(() => { const r = document.querySelector('.app').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    // The phone frame on its own (to put over the moving screen): status and home bars, bezel.
    writeFileSync(path.join(OUT, 'rect.json'), JSON.stringify(rect));
    for (const [name, title, sub] of SCENES) {
        // Status/home bars in the screen's colours, over the clip.
        const shot = still(name);
        const html = await withEdges(page, `${phone(shot, PW, phoneX, phoneY)}`, [shot]);
        await render(page, `<style>.screen{background:transparent!important}.phone{box-shadow:none!important}</style>` + html.replace(`background-image:url(${shot})"`, `background-image:none;opacity:0"`), path.join(OUT, `frame-${name}.png`), { w: W, h: H, transparent: true });
        await render(page, `<div style="position:absolute;left:60px;right:60px;top:330px;--title:104px;--sub:34px"><h1>${title}</h1><p class="sub">${sub}</p></div>`,
            path.join(OUT, `text-${name}.png`), { w: W, h: H, transparent: true });
    }
    // End card.
    await render(page, `<div class="bg"></div><div class="glow" style="width:900px;height:900px;left:90px;top:520px;background:rgba(242,107,29,.35)"></div><div class="grain"></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;padding-bottom:80px">
          <img src="${LOGO}" style="width:250px;height:250px;border-radius:56px;box-shadow:0 30px 80px rgba(0,0,0,.6)">
          <h1 style="--title:150px;margin-top:56px">Fitness Life</h1>
          <p style="font:900 74px/1 Display;text-transform:uppercase;color:#F26B1D;margin-top:26px;text-align:center">${T.endFree}</p>
          <p class="sub" style="--sub:40px;margin-top:26px">${T.endNoCard}</p>
          <p style="margin-top:70px;font-size:38px;color:rgba(255,255,255,.75)">${T.endDownload}</p>
          <p style="margin-top:10px;font-size:50px;font-weight:700">App Store · Google Play</p>
        </div>`, path.join(OUT, 'endcard.png'), { w: W, h: H });
    await page.close();
}

// ------------------------------------------------------------------ photos
const feed = async (name, html, w = 1080, h = 1350) => {
    const page = await page$(browser, w, h);
    const shots = [...html.matchAll(/background-image:url\((data:[^)]+)\)"/g)].map(m => m[1]);
    await render(page, await withEdges(page, html, shots), path.join(PHOTOS, `${name}.jpg`), { w, h });
    await page.close();
};
const BG = (gy = 70) => `<div class="bg" style="background: radial-gradient(120% 70% at 50% ${gy}%, #2a1408 0%, #120b07 45%, #0b0d10 80%)"></div><div class="grain"></div>`;

// 1. Cover: three phones.
await feed('01-premium-free', `${BG(78)}<div class="glow" style="width:900px;height:600px;left:90px;top:760px;background:rgba(242,107,29,.35)"></div>
  <div style="position:absolute;left:60px;right:60px;top:70px;--brand:34px"><div class="brand"><img src="${LOGO}">Fitness Life</div></div>
  <div style="position:absolute;left:50px;right:50px;top:160px;--title:112px;--sub:36px"><h1>${sceneText('home')[1]}</h1><p class="sub">${T.coverSub}</p></div>
  ${phone(still('photo'), 330, 75, 600, 'transform: rotate(-8deg); z-index:1')}
  ${phone(still('trainer'), 330, 675, 600, 'transform: rotate(8deg); z-index:1')}
  ${phone(still('home-start'), 380, 350, 520, 'z-index:2')}`);

// 2–10. One feature each.
const FEATURES = [
    ['02-ai-photo', 'photo'], ['03-ai-coach', 'trainer'], ['04-meal-plan', 'mealplan'], ['05-nutrition-coach', 'coach'], ['06-shopping-list', 'shopping'],
    ['07-fasting', 'fasting'], ['08-hands-free', 'guided'], ['09-programs', 'programs'], ['10-weekly-summary', 'weekly'],
].map(([file, shot]) => [file, shot, sceneText(shot)[1], T.features[shot] ?? sceneText(shot)[2]]);
const PILL = `<span style="display:inline-flex;align-items:center;gap:10px;padding:10px 22px;border-radius:999px;background:rgba(242,107,29,.14);border:1.5px solid rgba(242,107,29,.55);color:#ffb27f;font:800 26px Display;letter-spacing:.12em;text-transform:uppercase">${T.pill}</span>`;
for (const [file, shot, title, sub] of FEATURES) {
    await feed(file, `${BG(85)}<div class="glow" style="width:760px;height:520px;left:160px;top:820px;background:rgba(242,107,29,.30)"></div>
      <div style="position:absolute;left:56px;top:52px;--brand:26px"><div class="brand"><img src="${LOGO}">Fitness Life</div></div>
      <div style="position:absolute;left:60px;right:60px;top:140px;text-align:center">${PILL}</div>
      <div style="position:absolute;left:60px;right:60px;top:222px;--title:96px;--sub:33px"><h1>${title}</h1><p class="sub">${sub}</p></div>
      ${phone(still(shot), 560, 260, 560, 'box-shadow: 0 40px 90px rgba(0,0,0,.65), 0 0 0 2px rgba(255,255,255,.07) inset')}`);
}

// Stories (1080×1920): the cover and the features, phone bigger.
const story = async (name, shot, title, sub) => feed(`story-${name}`, `${BG(62)}<div class="glow" style="width:900px;height:900px;left:90px;top:900px;background:rgba(242,107,29,.30)"></div>
  <div style="position:absolute;left:60px;right:60px;top:300px;--title:104px;--sub:34px"><h1>${title}</h1><p class="sub">${sub}</p></div>
  ${phone(still(shot), 540, 270, 640, 'box-shadow: 0 40px 90px rgba(0,0,0,.65), 0 0 0 2px rgba(255,255,255,.07) inset')}`, 1080, 1920);
await story('00-premium-free', 'home-start', sceneText('home')[1], sceneText('home')[2]);
for (const [file, shot, title, sub] of FEATURES) await story(file, shot, title, sub);

await browser.close();
console.log('done');
