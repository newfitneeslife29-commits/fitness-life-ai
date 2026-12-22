import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

// New users get a tour of the app once; tests skip it, except the one about it.
// The same for the AI permission.
// Workout tests use the list of sets, except the ones about the guided mode.
test.beforeEach(async ({ page }, info) => {
    if (!info.title.startsWith('guided:')) await page.addInitScript(() => localStorage.setItem('fitness-life:workout-view', 'list'));
    // The AI permission is asked once; only its own test sees it.
    if (!info.title.startsWith('ai permission:')) await page.addInitScript(() => localStorage.setItem('fitness-life:ai-consent', '1'));
    // The campaign challenge's invitation (in its season) only in its own tests.
    if (!info.title.startsWith('featured:')) await page.addInitScript(() => localStorage.setItem('fitness-life:featured-invite:reto21', '1'));
    // The free Premium promotion (promo.ts) only in its own tests.
    if (!info.title.startsWith('promo:')) await page.addInitScript(() => localStorage.setItem('fitness-life:premium-free-until', 'none'));
    // Open Food Facts' search answers nothing unless a test says otherwise (never the real one).
    await page.route('https://world.openfoodfacts.org/cgi/**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { products: [] } }));
    if (info.title.startsWith('tour:')) return;
    await page.addInitScript(() => localStorage.setItem('fitness-life:guide-seen', '1'));
});

// Full journey on a phone viewport against the production build.

interface PlanAnswers { goal?: RegExp; days?: string; setup?: RegExp; level?: RegExp; limits?: string[]; loseToKg?: string }

const onboard = async (page: Page, opts: PlanAnswers = {}) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Empezar gratis' }).click();
    await answerPlanQuestions(page, opts);
};

// The AI trainer has one door: Routines → Tools.
const openAiTrainer = async (page: Page) => {
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('link', { name: /Entrenador IA/ }).click();
};

// The plan is ready: start it, and leave the account for later.
const startPlan = async (page: Page) => {
    await page.getByRole('button', { name: 'Empezar con este plan' }).click();
    await expect(page.getByRole('heading', { name: 'Guarda tu plan' })).toBeVisible();
    await page.getByRole('button', { name: 'Ahora no' }).click();
};

const answerPlanQuestions = async (page: Page, opts: PlanAnswers = {}) => {
    await expect(page.getByRole('heading', { name: 'Tu plan de fuerza en 1 minuto' })).toBeVisible();
    await page.getByLabel('¿Cómo te llamas? (opcional)').fill('Sebas');
    await page.getByRole('radio', { name: opts.goal ?? /Ganar músculo/ }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    // About you: nothing goes on until it is filled in.
    await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    await page.getByRole('radio', { name: 'Hombre' }).click();
    await page.getByLabel('Edad').fill('30');
    await page.getByLabel('Peso actual').fill('80');
    await page.getByLabel('Altura').fill('180');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    for (const limit of opts.limits ?? []) await page.getByRole('checkbox', { name: limit }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: opts.level ?? /Intermedio/ }).click();
    await page.getByRole('radio', { name: opts.days ?? '3', exact: true }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('radio', { name: opts.setup ?? /Gimnasio/ }).click();
    await page.getByRole('button', { name: 'Siguiente' }).click();
    if (opts.loseToKg) {
        await page.getByRole('radio', { name: 'Bajar' }).click();
        await page.getByLabel('Peso objetivo').fill(opts.loseToKg);
    } else {
        await page.getByRole('radio', { name: 'Mantener' }).click();
    }
    await page.getByRole('button', { name: 'Siguiente' }).click();
};

// Every exercise demo shows real photos (or an animation with its still), not broken images.
// Premium bought on this phone: the store copy is enough for the app.
const goPremium = async (page: Page) => {
    await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('fitness-life:v1')!);
        s.premium = { active: true, expiresAt: null, willRenew: false, manageUrl: null, checkedAt: new Date().toISOString() };
        localStorage.setItem('fitness-life:v1', JSON.stringify(s));
    });
    await page.reload();
};

const expectPhotosLoaded = async (page: Page) => {
    const demo = page.getByRole('img', { name: /^Cómo se hace/ }).first();
    const video = demo.locator('video');
    const src = await video.count() ? await video.first().getAttribute('poster') : await demo.locator('img').first().getAttribute('src');
    expect(src).toBeTruthy();
    const still = await page.request.get(new URL(src!, page.url()).href);
    expect(still.ok()).toBe(true);
    expect((await still.body()).length).toBeGreaterThan(2000);
    if (await video.count()) {
        const clip = await page.request.get(new URL((await video.first().getAttribute('src'))!, page.url()).href);
        expect(clip.ok()).toBe(true);
    }
};

test('onboarding builds a plan that matches the answers', async ({ page }) => {
    await onboard(page, { days: '4' });
    await expect(page.getByRole('heading', { name: 'Torso / Pierna' })).toBeVisible();
    await expect(page.getByText('Día 4')).toBeVisible();
    await startPlan(page);
    await expect(page.getByRole('heading', { name: '0 de 4 entrenos esta semana' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Torso fuerza' })).toBeVisible();
});

test('home setup gets a bodyweight plan', async ({ page }) => {
    await onboard(page, { setup: /En casa sin material/ });
    await expect(page.getByRole('heading', { name: 'En casa sin material' })).toBeVisible();
});

test('beginner at home with sore knees: guided plan, guides, programs and the voice timer', async ({ page }) => {
    // Record what the voice says instead of speaking.
    await page.addInitScript(() => {
        const spoken: string[] = [];
        (window as unknown as { spoken: string[] }).spoken = spoken;
        class Utterance { lang = ''; rate = 1; constructor(public text: string) {} }
        Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
        Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u: Utterance) => spoken.push(u.text), cancel: () => {} } });
    });
    await onboard(page, { setup: /En casa sin material/, level: /Principiante/, limits: ['Rodillas'], loseToKg: '75' });
    await expect(page.getByRole('heading', { name: 'Primeros pasos en casa' })).toBeVisible();
    // Squats and lunges are swapped for knee-friendly moves.
    await expect(page.getByText(/Sentadilla sin peso/)).toHaveCount(0);
    await expect(page.getByText(/Puente de glúteo/).first()).toBeVisible();
    await startPlan(page);

    // Progress: the weight goal. Home: the beginner guide.
    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await expect(page.getByText('Te faltan 5 kg')).toBeVisible();
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await page.getByRole('link', { name: /¿Empiezas a entrenar\?/ }).click();
    await expect(page.getByRole('heading', { name: 'Empieza desde cero' })).toBeVisible();
    await page.getByRole('link', { name: /Cómo funciona un entreno/ }).click();
    await expect(page.getByRole('heading', { name: 'Cómo funciona un entreno' })).toBeVisible();

    // Programs: Premium ones are locked for free users.
    await page.goto('/#/programas');
    await page.getByRole('button', { name: /Quema grasa en casa/ }).click();
    await expect(page.getByRole('link', { name: 'Desbloquear con Premium' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await page.getByRole('button', { name: /^En casa sin material/ }).click();
    await page.getByRole('button', { name: 'Usar este programa' }).click();
    await page.getByRole('button', { name: 'Crear plan' }).click();
    await expect(page.getByRole('heading', { name: 'Tu plan · En casa sin material' })).toBeVisible();

    // Timed exercise: the voice counts in and the seconds go into the set.
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    const plank = page.getByRole('region', { name: 'Plancha', exact: true });
    await plank.getByRole('button', { name: 'Iniciar cronómetro' }).click();
    await expect(plank.getByText('Prepárate')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken), { timeout: 8000 }).toEqual(['3', '2', '1', '¡Ya!']);
    await page.waitForTimeout(1200);
    await plank.getByRole('button', { name: 'Terminar serie' }).click();
    await expect(plank.getByLabel('Marcar serie 1 como hecha')).toHaveAttribute('aria-pressed', 'true');
    expect(Number(await plank.getByLabel('Repeticiones serie 1').inputValue())).toBeGreaterThanOrEqual(1);
});

test('log a workout, get a heavier suggestion next time, and keep data after reload', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();

    // First exercise of "Cuerpo completo A" for an intermediate: squat 3 x 6-10.
    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await expect(squat.getByText(/Primera vez/)).toBeVisible();
    // How-to photos while training.
    await squat.getByRole('button', { name: 'Cómo se hace' }).last().click();
    await expect(squat.getByRole('img', { name: 'Cómo se hace: Sentadilla con barra' }).last()).toBeVisible();
    await expectPhotosLoaded(page);
    await squat.getByRole('button', { name: 'Ocultar' }).click();
    for (let i = 1; i <= 3; i++) {
        await squat.getByLabel(`Peso serie ${i}`).fill('80');
        await squat.getByLabel(`Repeticiones serie ${i}`).fill('10');
        await squat.getByLabel(`Marcar serie ${i} como hecha`).click();
    }
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('button', { name: 'Saltar' }).click();
    await expect(page.getByRole('timer')).toHaveCount(0);
    await expect(page.getByText('3/', { exact: false })).toBeVisible();

    // The workout survives leaving the screen and a full reload.
    await page.getByRole('button', { name: /Volver/ }).click();
    await expect(page.getByRole('button', { name: /Entreno en curso/ })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: /Entreno en curso/ }).click();
    await expect(page.getByRole('region', { name: 'Sentadilla con barra' }).getByLabel('Peso serie 1')).toHaveValue('80');

    await page.getByRole('button', { name: 'Terminar' }).click();
    // Unmarked sets are not saved: confirm in the app's own dialog.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
    await expect(page.getByText('Entreno guardado')).toBeVisible();
    await expect(page.getByText('80 × 10').first()).toBeVisible();
    await page.getByRole('link', { name: 'Listo' }).click();

    await expect(page.getByRole('heading', { name: '1 de 3 entrenos esta semana' })).toBeVisible();
    // The plan rotated to day B.
    await expect(page.getByRole('heading', { name: 'Cuerpo completo B' })).toBeVisible();

    // Repeat day A: every set hit the top of the range, so +5 kg and back to 6 reps.
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('button', { name: 'Empezar Cuerpo completo A' }).click();
    const again = page.getByRole('region', { name: 'Sentadilla con barra' });
    await expect(again.getByText('Toca subir: 85 kg × 6 (+5 kg)')).toBeVisible();
    await expect(again.getByLabel('Peso serie 1')).toHaveValue('85');
    await expect(again.getByLabel('Repeticiones serie 1')).toHaveValue('6');
    await expect(again.getByText('80×10').first()).toBeVisible(); // "Anterior" column

    await page.getByRole('button', { name: 'Descartar entreno' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar' }).click();
    await expect(page.getByRole('heading', { name: '1 de 3 entrenos esta semana' })).toBeVisible();

    await page.reload();
    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await expect(page.getByText('1 entreno registrado')).toBeVisible();
    await expect(page.getByRole('link', { name: /Sentadilla con barra/ }).first()).toBeVisible();
});

test('create a custom routine and train it', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('link', { name: 'Nueva' }).click();
    await page.getByLabel('Nombre').fill('Brazos');
    await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
    await page.getByLabel('Buscar ejercicio').fill('martillo');
    await page.getByRole('button', { name: /Curl martillo/ }).first().click(); // the curated one, then the library's
    await page.getByLabel('Series').fill('4');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByText('Mis rutinas')).toBeVisible();
    await page.getByRole('button', { name: 'Empezar Brazos' }).click();
    const curl = page.getByRole('region', { name: 'Curl martillo' });
    await expect(curl.getByLabel('Peso serie 4')).toBeVisible();
});

test('export a backup from settings', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^fitness-life-\d{4}-\d{2}-\d{2}\.json$/);
});

test('exercise library search and detail', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('link', { name: /^Ejercicios/ }).click();
    await page.getByLabel('Buscar ejercicio').fill('dominada');
    await page.getByRole('link', { name: /Dominadas/ }).click();
    await expect(page.getByRole('heading', { name: 'Dominadas' })).toBeVisible();
    // Start and end photos of the movement.
    await expect(page.getByRole('img', { name: 'Cómo se hace: Dominadas' })).toBeVisible();
    await expectPhotosLoaded(page);
    await expect(page.getByText('la app te sugerirá una repetición más')).toBeVisible();
    await expect(page.getByText('Todavía no has hecho este ejercicio.')).toBeVisible();
});

test('full exercise library: search in two languages, steps, animation, and add one to a routine', async ({ page }) => {
    // Photos and animations come from public CDNs: answer with a tiny image.
    const images: string[] = [];
    for (const host of ['https://cdn.jsdelivr.net/**', 'https://static.exercisedb.dev/**']) {
        await page.route(host, route => { images.push(route.request().url()); return route.fulfill({ contentType: 'image/png', body: PNG }); });
    }
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('link', { name: /^Ejercicios/ }).click();

    // Searching the essentials points to the library when it has more.
    await page.getByLabel('Buscar ejercicio').fill('sit-up');
    await page.getByRole('button', { name: /más en la biblioteca/ }).click();
    await expect(page.getByRole('tab', { name: /^Biblioteca/ })).toHaveAttribute('aria-selected', 'true');
    const item = page.locator('a[href$="/ejercicios/lib-3-4-sit-up"]');
    await expect(item).toBeVisible();
    await item.click();
    await expect(page).toHaveURL(/\/ejercicios\/lib-3-4-sit-up$/);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Ejercicios');

    const name = (await page.getByRole('heading', { level: 1 }).textContent())!.trim();
    expect(name.length).toBeGreaterThan(3);
    await expect(page.locator('ol li')).toHaveCount(5);
    expect(images.some(u => u.includes('free-exercise-db') && u.endsWith('3_4_Sit-Up/0.jpg'))).toBe(true);
    await page.getByRole('button', { name: 'Ver animación' }).click();
    await expect(page.getByText('Animación: ExerciseDB')).toBeVisible();
    await expect.poll(() => images.some(u => u.startsWith('https://static.exercisedb.dev/media/'))).toBe(true);
    await page.getByRole('button', { name: 'Ver fotos' }).click();
    await expect(page.getByText('Animación: ExerciseDB')).toHaveCount(0);

    // Add it to a new routine and train it.
    await page.getByRole('button', { name: 'Volver' }).click();
    await page.getByRole('button', { name: 'Volver' }).click();
    await page.getByRole('link', { name: 'Nueva' }).click();
    await page.getByLabel('Nombre').fill('Abdomen');
    await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
    await page.getByLabel('Buscar ejercicio').fill('sit-up');
    await expect(page.getByText(/^De la biblioteca/)).toBeVisible();
    await page.getByRole('button', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')) }).first().click();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('button', { name: 'Empezar Abdomen' }).click();
    await expect(page.getByRole('region', { name })).toBeVisible();
});

test('plate calculator, achievements, notes and body weight', async ({ page }) => {
    // Daytime, so the night-owl medal does not unlock too.
    await page.clock.setFixedTime(new Date('2026-10-07T10:00:00'));
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();

    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await squat.getByLabel('Peso serie 1').fill('100');
    await squat.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByRole('dialog', { name: 'Sentadilla con barra' }).getByRole('button', { name: 'Discos y calentamiento' }).click();
    const sheet = page.getByRole('dialog', { name: /Discos/ });
    await expect(sheet.getByText('25 + 15', { exact: true })).toBeVisible();
    await expect(sheet.getByText('85 kg × 1')).toBeVisible();
    await sheet.getByRole('button', { name: 'Cerrar' }).click();
    await expect(sheet).toHaveCount(0);

    await squat.getByLabel('Marcar serie 1 como hecha').click();
    await page.getByRole('button', { name: 'Terminar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();

    // First workout unlocks the first medal.
    await expect(page.getByText('Logro nuevo')).toBeVisible();
    await expect(page.getByText('Primer paso')).toBeVisible();
    await page.getByLabel('Notas del entreno').fill('Buenas sensaciones');
    await page.getByRole('link', { name: 'Listo' }).click();
    // Plus the first weigh-in, logged at sign-up (shown in Progress).
    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await expect(page.getByText(/^2 de \d+ conseguidos$/)).toBeVisible();

    // The workout, from the history.
    await page.getByRole('link', { name: /Cuerpo completo A/ }).first().click();
    await expect(page.getByLabel('Notas del entreno')).toHaveValue('Buenas sensaciones');

    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await page.getByLabel('Peso corporal de hoy').fill('78,4');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('78,4 kg').first()).toBeVisible();
    await expect(page.getByRole('img', { name: /días entrenados/ })).toBeVisible();
});

test('switch language in onboarding and settings', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Idioma: Español' }).click();
    await page.getByRole('radio', { name: /English/ }).click();
    await expect(page.getByText('Language changed to English')).toBeVisible();
    await page.getByRole('button', { name: 'Start for free' }).click();
    await expect(page.getByRole('heading', { name: 'Your strength plan in 1 minute' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    // In English, pounds and feet.
    await page.getByRole('radio', { name: 'Female' }).click();
    await page.getByLabel('Age').fill('28');
    await page.getByLabel('Current weight').fill('150');
    await page.getByLabel('Height').fill('5');
    await page.locator('#about-in').fill('6');
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: 'Maintain' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'First steps at the gym' })).toBeVisible();
    await page.getByRole('button', { name: 'Start with this plan' }).click();
    await expect(page.getByRole('heading', { name: 'Save your plan' })).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('heading', { name: '0 of 3 workouts this week' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nutrition', exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: /English/ }).click();
    await page.getByRole('radio', { name: /Português/ }).click();
    await expect(page.getByText('Idioma alterado para Português')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Início', exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole('link', { name: 'Início', exact: true }).click();
    await expect(page.getByRole('heading', { name: '0 de 3 treinos nesta semana' })).toBeVisible();
    // Names of generated routines follow the language too.
    await expect(page.getByRole('heading', { name: 'Início A' })).toBeVisible();
});

test('welcome screen leads to onboarding and back', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Entrena con un plan/ })).toBeVisible();
    // The training video behind the welcome and sign-up screens is bundled.
    const video = await page.request.get('./welcome.mp4');
    expect(video.ok()).toBe(true);
    expect((await video.body()).length).toBeGreaterThan(100_000);
    // Straight to the questions: the account is offered once the plan is ready.
    await page.getByRole('button', { name: 'Empezar gratis' }).click();
    await expect(page.getByRole('heading', { name: 'Tu plan de fuerza en 1 minuto' })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).click();
    await expect(page.getByRole('button', { name: 'Empezar gratis' })).toBeVisible();
});

test('dark (carbon) by default, light can be chosen, and System follows the phone', async ({ page }) => {
    // Even on a phone set to light, the app starts dark: the brand look.
    await page.emulateMedia({ colorScheme: 'light' });
    await onboard(page);
    await startPlan(page);
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/light/);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0d0d0f');

    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: 'Claro' }).click();
    await expect(html).toHaveClass(/light/);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f4f5f7');
    await page.reload();
    await expect(html).toHaveClass(/light/);

    await page.getByRole('radio', { name: 'Sistema' }).click();
    await expect(html).toHaveClass(/light/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html).not.toHaveClass(/light/);

    await page.getByRole('radio', { name: 'Oscuro' }).click();
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html).not.toHaveClass(/light/);
});

// Fake Supabase: anonymous sign-in plus the nutrition-coach function.
// Free users get no AI (the server answers 402); Premium users get 300 uses a month.
const mockAi = async (page: Page, calls: Record<string, unknown>[], opts: { premium?: boolean; trials?: Record<string, { used: number; limit: number }>; reports?: Record<string, unknown>[]; feedback?: Record<string, unknown>[] } = {}) => {
    // RevenueCat is not reachable in tests: the paywall falls back to the default price.
    await page.route('https://api.revenuecat.com/**', route => route.abort());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await page.route('http://ai.test/**', async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('/auth/v1/signup')) {
            return route.fulfill({
                headers: cors, json: {
                    access_token: 'token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
                    refresh_token: 'refresh', user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', is_anonymous: true },
                },
            });
        }
        if (url.includes('/functions/v1/nutrition-coach')) {
            const body = req.postDataJSON();
            const usage = opts.premium ? { used: calls.length, limit: 300, premium: true } : { used: 0, limit: 0, premium: false, trials: opts.trials };
            if (body.action === 'status') return route.fulfill({ headers: cors, json: { usage } });
            calls.push(body);
            if (!opts.premium) return route.fulfill({ status: 402, headers: cors, json: { error: 'premium required', usage } });
            if (body.action === 'estimate' || body.action === 'photo') {
                return route.fulfill({
                    headers: cors, json: {
                        name: 'Desayuno de huevos', note: 'Supuse huevos grandes.',
                        items: [
                            { name: 'Huevos revueltos', grams: 120, kcal: 180, protein: 13, carbs: 1, fat: 13 },
                            { name: 'Tostada integral', grams: 40, kcal: 100, protein: 4, carbs: 18, fat: 1 },
                        ],
                    },
                });
            }
            if (body.action === 'routine') {
                return route.fulfill({
                    headers: cors, json: {
                        name: 'Pierna express', note: 'Pierna y glúteo en 30 minutos.',
                        exercises: [
                            { exerciseId: 'prensa', sets: 3, repMin: 10, repMax: 12, restSec: 90 },
                            { exerciseId: 'hip-thrust', sets: 3, repMin: 8, repMax: 12, restSec: 90 },
                            { exerciseId: 'curl-femoral', sets: 3, repMin: 10, repMax: 15, restSec: 60 },
                            { exerciseId: 'plancha', sets: 3, repMin: 30, repMax: 45, restSec: 45 },
                        ],
                    },
                });
            }
            if (body.action === 'trainer') return route.fulfill({ headers: cors, json: { text: 'Hoy toca Cuerpo completo A: sentadilla 3×6–10 con 80 kg.' } });
            if (body.action === 'mealplan' && body.text === 'falla') {
                // Long answers arrive as HTTP 200 and carry their error inside.
                return route.fulfill({ headers: cors, body: `   ${JSON.stringify({ error: 'truncated', status: 502, usage })}` });
            }
            if (body.action === 'mealplan') {
                // Each day's dishes carry the day number, so the test can tell the days apart.
                const days = Array.from({ length: 7 }, (_, d) => ({
                    meals: [
                        { slot: 'desayuno', time: '07:30', name: `Avena con huevos ${d + 1}`, foods: ['60 g de avena', '2 huevos revueltos'], kcal: 520, protein: 32, carbs: 55, fat: 18 },
                        { slot: 'almuerzo', time: '13:30', name: `Pollo con arroz ${d + 1}`, foods: ['150 g de pechuga de pollo', '1 taza de arroz'], kcal: 750, protein: 55, carbs: 85, fat: 15 },
                        { slot: 'cena', time: '20:00', name: `Atún con papas ${d + 1}`, foods: ['1 lata de atún', '200 g de papa'], kcal: 600, protein: 40, carbs: 60, fat: 20 },
                    ],
                }));
                return route.fulfill({ headers: cors, json: { name: 'Plan para ganar músculo', note: 'Cocina el arroz para tres días.', days } });
            }
            return route.fulfill({ headers: cors, json: { text: 'Prueba pechuga de pollo (150 g, unos 45 g de proteína) con arroz y verduras.' } });
        }
        if (url.includes('/rest/v1/app_feedback') && req.method() === 'POST') {
            opts.feedback?.push(req.postDataJSON());
            return route.fulfill({ status: 201, headers: cors, body: '' });
        }
        if (url.includes('/rest/v1/ai_reports') && req.method() === 'POST') {
            opts.reports?.push(req.postDataJSON());
            return route.fulfill({ status: 201, headers: cors, body: '' });
        }
        return route.fulfill({ status: 404, headers: cors, body: '' });
    });
};

test('tour: new users see the app guide once, and Ajustes has it, feedback, privacy and every language', async ({ page }) => {
    const feedback: Record<string, unknown>[] = [];
    await mockAi(page, [], { feedback });
    await onboard(page);
    await startPlan(page);

    // The tour, right after setting up the plan.
    const tour = page.getByRole('dialog', { name: 'Guía de la app' });
    await expect(tour.getByRole('heading', { name: '¡Bienvenido a Fitness Life!' })).toBeVisible();
    await tour.getByRole('button', { name: 'Siguiente' }).click();
    await expect(tour.getByRole('heading', { name: 'Inicio: tu entreno de hoy' })).toBeVisible();
    for (let i = 0; i < 12; i++) await tour.getByRole('button', { name: 'Siguiente' }).click();
    await expect(tour.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
    await tour.getByRole('button', { name: '¡A entrenar!' }).click();
    await expect(tour).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: '0 de 3 entrenos esta semana' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Guía de la app' })).toHaveCount(0);

    // Ajustes → the guide again, any time.
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: /Guía de la app/ }).click();
    await expect(page.getByRole('heading', { name: '¡Bienvenido a Fitness Life!' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();

    // Privacy policy, inside the app.
    await page.getByRole('link', { name: /Política de privacidad/ }).click();
    await expect(page.getByRole('heading', { name: 'Política de privacidad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tus comentarios' })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).click();

    // Where the health numbers come from: every source, with its link.
    await page.getByRole('link', { name: /Fuentes y referencias/ }).click();
    await expect(page.getByRole('heading', { name: 'Fuentes y referencias' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Adult BMI Categories/ })).toHaveAttribute('href', 'https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html');
    await page.getByRole('button', { name: 'Volver' }).click();

    // Feedback straight from the app.
    await page.getByRole('link', { name: /Enviar comentarios/ }).click();
    await page.getByRole('radio', { name: 'Un problema' }).click();
    await page.getByRole('radio', { name: '4 de 5 estrellas' }).click();
    await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('El temporizador no suena con el móvil en silencio');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(page.getByText('¡Gracias! Recibimos tu mensaje')).toBeVisible();
    expect(feedback[0]).toMatchObject({ kind: 'problem', rating: 4, message: 'El temporizador no suena con el móvil en silencio', lang: 'es', platform: 'web' });

    // Every language, with a notice in the new one.
    await page.getByRole('button', { name: /Español/ }).click();
    const languages = page.getByRole('dialog', { name: 'Idioma' });
    await expect(languages.getByRole('radio')).toHaveCount(15);
    await languages.getByRole('textbox', { name: 'Buscar idioma' }).fill('fren');
    await languages.getByRole('radio', { name: /Français/ }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('button', { name: /Français/ })).toBeVisible();
    await page.getByRole('button', { name: /Français/ }).click();
    await page.getByRole('radio', { name: /Español/ }).click();
    await expect(page.getByText('Idioma cambiado a Español')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('nutrition: targets, meals by hand and with AI, and the AI coach (Premium)', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    const reports: Record<string, unknown>[] = [];
    await mockAi(page, calls, { premium: true, reports });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    // From the sign-up answers (man, 30, 180 cm, 80 kg, a bit active, "Ganar músculo"):
    // Mifflin-St Jeor 1780 × 1.5 + 250 → 2900 kcal, 2 g/kg → 160 g protein.
    await expect(page.getByText('0 de 2900 kcal')).toBeVisible();
    await expect(page.getByText('0 / 160 g')).toBeVisible();

    // By hand: calories worked out from the macros.
    await page.getByRole('button', { name: 'Añadir comida' }).click();
    await page.getByRole('tab', { name: 'Manual' }).click();
    await page.getByLabel('Nombre').fill('Batido de proteína');
    await page.getByLabel('Proteína (g)').fill('25');
    await page.getByLabel('Carbohidratos (g)').fill('5');
    await page.getByLabel('Grasa (g)').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Añadir' }).click();
    await expect(page.getByText('Batido de proteína')).toBeVisible();
    await expect(page.getByText('138 de 2900 kcal')).toBeVisible();

    // With AI: describe it, review the estimate, add it.
    await page.getByRole('button', { name: 'Añadir comida' }).click();
    await page.getByLabel('Describe lo que comiste').fill('2 huevos revueltos y una tostada');
    await page.getByRole('button', { name: 'Calcular con IA' }).click();
    await expect(page.getByText('Desayuno de huevos')).toBeVisible();
    await expect(page.getByText('280 kcal · P 17 g · C 19 g · G 14 g')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reportar este resultado' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Añadir' }).click();
    await expect(page.getByText('418 de 2900 kcal')).toBeVisible();
    expect(calls[0]).toMatchObject({ action: 'estimate', lang: 'es', text: '2 huevos revueltos y una tostada' });

    // The coach gets the user's goal and what they ate today.
    await page.getByRole('button', { name: '¿Qué ceno para llegar a mi proteína?' }).click();
    await expect(page.getByText(/pechuga de pollo/)).toBeVisible();
    expect(calls[1]).toMatchObject({
        action: 'chat', lang: 'es',
        context: { goal: 'musculo', weightKg: 80, targets: { kcal: 2900, protein: 160 }, today: { kcal: 418, protein: 42 }, sex: 'hombre', age: 30, heightCm: 180, activity: 'ligero' },
        messages: [{ role: 'user', text: '¿Qué ceno para llegar a mi proteína?' }],
    });

    // Any AI answer can be reported, with a reason and optional details.
    await page.getByRole('button', { name: 'Reportar esta respuesta' }).click();
    const sheet = page.getByRole('dialog', { name: 'Reportar respuesta de la IA' });
    await expect(sheet.getByRole('button', { name: 'Enviar reporte' })).toBeDisabled();
    await sheet.getByRole('radio', { name: 'Peligrosa para la salud' }).click();
    await sheet.getByLabel('Detalles (opcional)').fill('No tiene en cuenta mi alergia');
    await sheet.getByRole('button', { name: 'Enviar reporte' }).click();
    await expect(page.getByText('Gracias, lo revisaremos')).toBeVisible();
    await expect(sheet).toBeHidden();
    expect(reports).toEqual([expect.objectContaining({
        kind: 'coach', reason: 'harmful', note: 'No tiene en cuenta mi alergia',
        question: '¿Qué ceno para llegar a mi proteína?', content: expect.stringContaining('pechuga de pollo'),
    })]);

    // Everything stays after a reload.
    await page.reload();
    await expect(page.getByText(/pechuga de pollo/)).toBeVisible();
    await expect(page.getByText('418 de 2900 kcal')).toBeVisible();
});

const AI_FAILED = 'Algo falló al consultar al asistente. Inténtalo de nuevo.';

test('AI meal plan (Premium): made for the user, shown by day in order, and logged with one tap', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls, { premium: true });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    await page.getByRole('button', { name: /Crea tu plan de comidas con IA/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Plan de comidas con IA' });
    // A failure on the server is told, and nothing is saved.
    await sheet.getByLabel('¿Algo que debamos saber? (opcional)').fill('falla');
    await sheet.getByRole('button', { name: 'Crear mi plan' }).click();
    await expect(page.getByText(AI_FAILED)).toBeVisible();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('radio', { name: '3 comidas' }).click();
    await sheet.getByLabel('¿Algo que debamos saber? (opcional)').fill('no como cerdo');
    await sheet.getByRole('button', { name: 'Comida económica' }).click();
    await sheet.getByRole('button', { name: 'Crear mi plan' }).click();
    await expect(page.getByText('Plan de comidas guardado')).toBeVisible();
    expect(calls.filter(c => c.action === 'mealplan').at(-1)).toMatchObject({
        action: 'mealplan', lang: 'es', mealsPerDay: 3, text: 'no como cerdo, Comida económica',
        context: { goal: 'musculo', targets: { kcal: 2900, protein: 160 } },
    });

    // Today's menu, in order, with the amounts.
    const today = (new Date().getDay() + 6) % 7 + 1;
    await expect(page.getByText('Plan para ganar músculo')).toBeVisible();
    await expect(page.getByText('Hoy te toca')).toBeVisible();
    await expect(page.getByText(`Avena con huevos ${today}`)).toBeVisible();
    await expect(page.getByText('150 g de pechuga de pollo').first()).toBeVisible();
    await expect(page.getByText('Total del día: 1870 kcal · P 127 g · C 200 g · G 53 g')).toBeVisible();
    const times = await page.locator('ol li > span.tabular-nums').allTextContents();
    expect(times).toEqual(['07:30', '13:30', '20:00']);

    // One tap logs a meal of today; it counts toward the day's calories.
    await page.getByRole('button', { name: `Anotar Pollo con arroz ${today} como comido` }).click();
    await expect(page.getByText(`Anotado: Pollo con arroz ${today}`)).toBeVisible();
    await expect(page.getByText('750 de 2900 kcal')).toBeVisible();
    await expect(page.getByText('Anotado', { exact: true })).toBeVisible();

    // Other days show their own menu, without logging buttons.
    const other = today === 7 ? 1 : today + 1;
    await page.getByRole('tablist', { name: 'Días de la semana' }).getByRole('tab').nth(other - 1).click();
    await expect(page.getByText(`Cena`).first()).toBeVisible();
    await expect(page.getByText(`Atún con papas ${other}`)).toBeVisible();
    await expect(page.getByRole('button', { name: /como comido/ })).toHaveCount(0);

    // Reminders can be turned off; the plan stays after a reload.
    const reminders = page.getByRole('switch', { name: 'Avisos de cada comida' });
    await expect(reminders).toHaveAttribute('aria-checked', 'true');
    await reminders.click();
    await expect(reminders).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(page.getByText(`Avena con huevos ${today}`)).toBeVisible();
    await expect(page.getByText('Anotado', { exact: true })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Avisos de cada comida' })).toHaveAttribute('aria-checked', 'false');

    // It can be deleted.
    await page.getByRole('button', { name: 'Borrar plan de comidas' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Borrar' }).click();
    await expect(page.getByRole('button', { name: /Crea tu plan de comidas con IA/ })).toBeVisible();
});

test('nutrition: water for the day and saved recipes', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    // 80 kg × 35 ml = 2800 → 3 L (12 glasses); the "muscle" diet is 2 g/kg of protein: +250 ml.
    await expect(page.getByLabel('Agua: 0 de 3,25 litros')).toBeVisible();
    await expect(page.getByText('+ 250 ml por tu dieta alta en proteína')).toBeVisible();
    await page.getByRole('button', { name: 'Añadir un vaso de agua (250 ml)' }).click();
    await page.getByRole('button', { name: 'Añadir un vaso de agua (250 ml)' }).click();
    await expect(page.getByLabel('Agua: 0,5 de 3,25 litros')).toBeVisible();
    await expect(page.getByText('Te faltan 11 vasos para tu meta de hoy')).toBeVisible();
    await page.getByRole('button', { name: 'Quitar un vaso' }).click();
    await expect(page.getByLabel('Agua: 0,25 de 3,25 litros')).toBeVisible();

    // A recipe with its macros per serving, logged with one tap.
    await page.getByRole('button', { name: /Guarda tus recetas/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Nueva receta' });
    await sheet.getByLabel('Nombre').fill('Pancakes de avena');
    await sheet.getByLabel('Porciones que salen').fill('2');
    await sheet.getByLabel('Ingredientes (uno por línea)').fill('80 g de avena\n1 plátano\n2 huevos');
    await sheet.getByLabel('Proteína (g)').fill('15');
    await sheet.getByLabel('Carbohidratos (g)').fill('40');
    await sheet.getByLabel('Grasa (g)').fill('8');
    await sheet.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Receta guardada')).toBeVisible();
    await page.getByRole('button', { name: 'Anotar una porción de Pancakes de avena' }).click();
    await expect(page.getByText('292 de 2900 kcal')).toBeVisible();
    await page.locator('button[aria-expanded]', { hasText: 'Pancakes de avena' }).click();
    await expect(page.getByText('Salen 2 porciones', { exact: false })).toBeVisible();
    await expect(page.getByText('1 plátano')).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Agua: 0,25 de 3,25 litros')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anotar una porción de Pancakes de avena' })).toBeVisible();
});

test('nutrition: intermittent fasting with a plan, the time to the goal and the history', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-10-20T20:00:00') });
    await onboard(page);
    await startPlan(page);
    await goPremium(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    await page.getByRole('radio', { name: '18 h de ayuno y 6 h para comer' }).click();
    await expect(page.getByRole('radio', { name: '18 h de ayuno y 6 h para comer' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Empezar ayuno' }).click();
    await expect(page.getByText(/Faltan 18 h 00 min · Meta a las 14:00/)).toBeVisible();

    // Still running after closing the app.
    await page.clock.fastForward('10:00:00');
    await page.reload();
    await expect(page.getByText(/Faltan 8 h 00 min/)).toBeVisible();
    await page.clock.fastForward('08:30:00');
    await expect(page.getByText('¡Meta cumplida! Ya puedes comer cuando quieras.')).toBeVisible();
    await page.getByRole('button', { name: 'Terminar ayuno' }).click();
    await expect(page.getByText('Ayuno de 18 h 30 min guardado.')).toBeVisible();
    await expect(page.getByText('Último ayuno: 18 h 30 min')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar ayuno' })).toBeVisible();
});

test('invite a friend: my code, and entering the code of who invited me', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const redeemed: unknown[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/rpc\/referral_my_code|functions\/v1\/referral)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (req.url().includes('referral_my_code')) return route.fulfill({ headers: cors, json: [{ code: 'ABC234', friends: 2 }] });
        const body = req.postDataJSON() as { code: string };
        redeemed.push(body);
        if (body.code === 'ABC234') return route.fulfill({ status: 400, headers: cors, json: { error: 'own_code' } });
        return route.fulfill({ headers: cors, json: { ok: true, days: 7 } });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: /Invita a un amigo/ }).click();

    await expect(page.getByLabel('Tu código: A B C 2 3 4')).toBeVisible();
    await expect(page.getByText('2 amigos se unieron con tu código')).toBeVisible();

    const input = page.getByLabel('Código de invitación');
    await input.fill('abc-234');
    await expect(input).toHaveValue('ABC234');
    await page.getByRole('button', { name: 'Canjear' }).click();
    await expect(page.getByText('Ese es tu propio código 😉')).toBeVisible();
    await input.fill('zx9k7m');
    await page.getByRole('button', { name: 'Canjear' }).click();
    await expect(page.getByText('¡Listo! Tienes 1 semana de Premium gratis.')).toBeVisible();
    expect(redeemed).toEqual([{ action: 'redeem', code: 'ABC234' }, { action: 'redeem', code: 'ZX9K7M' }]);
});

test('gift code from a store order: a month of Premium', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const redeemed: unknown[] = [];
    await page.route(/http:\/\/ai\.test\/functions\/v1\/referral/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const body = req.postDataJSON() as { code: string };
        redeemed.push(body);
        if (body.code === 'USED2345') return route.fulfill({ status: 409, headers: cors, json: { error: 'used_code' } });
        return route.fulfill({ headers: cors, json: { ok: true, duration: 'monthly' } });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: /Canjear un código/ }).click();

    const input = page.getByLabel('Canjear un código');
    await input.fill('used-2345');
    await page.getByRole('button', { name: 'Canjear' }).click();
    await expect(page.getByText('Ese código ya se usó.')).toBeVisible();
    await input.fill('abcd-2345');
    await expect(input).toHaveValue('ABCD2345');
    await page.getByRole('button', { name: 'Canjear' }).click();
    await expect(page.getByText('¡Listo! Tienes 1 mes de Premium gratis 🎁')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fitness Life Premium' })).toBeVisible();
    expect(redeemed).toEqual([{ action: 'gift', code: 'USED2345' }, { action: 'gift', code: 'ABCD2345' }]);

    // The link on the card fills the code in.
    await page.goto('/#/codigo?c=WXYZ2345');
    await expect(page.getByLabel('Canjear un código')).toHaveValue('WXYZ2345');
});

test('featured: the January challenge is offered right after sign-up, one tap to join', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-01-05T10:00:00') });
    await onboard(page);
    await startPlan(page);
    const invite = page.getByRole('dialog', { name: 'Reto 21 días' });
    await expect(invite).toBeVisible();
    await expect(invite.getByText('Entrena o muévete 15 de 21 días')).toBeVisible();
    await invite.getByRole('button', { name: 'Me apunto' }).click();
    await expect(page.getByText('¡Ya estás en el «Reto 21 días»!', { exact: false })).toBeVisible();
    await expect(invite).toHaveCount(0);
    // The story card to share it: "I joined the 21-day challenge".
    const share = page.getByRole('dialog', { name: 'Comparte tu reto' });
    await expect(share.getByRole('img', { name: /Reto 21 días/ })).toBeVisible();
    await share.getByRole('button', { name: 'Cerrar' }).click();
    // Home: the challenge is the main card, with the day and the progress.
    const top = page.getByRole('region', { name: 'Reto 21 días' });
    await expect(top).toContainText('Día 1 de 21');
    await expect(top).toContainText('1 de 15 días activos · Quedan 21 días');
    await expect(page.getByRole('button', { name: 'Me apunto' })).toHaveCount(0);
    // It can be shared again from there.
    await top.getByRole('button', { name: 'Compartir que me uní' }).click();
    await expect(share).toBeVisible();
    await share.getByRole('button', { name: 'Cerrar' }).click();
    await top.getByRole('link').click();
    await expect(page.getByRole('article', { name: 'Reto 21 días' })).toContainText('1 de 15');
    // Asked once: not again after a reload.
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Reto 21 días' })).toHaveCount(0);
});

test('featured: "not now", then one tap on the home card; out of season, nothing', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-28T10:00:00') });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('dialog', { name: 'Reto 21 días' }).getByRole('button', { name: 'Ahora no' }).click();
    const top = page.getByRole('region', { name: 'Reto 21 días' });
    await top.getByRole('button', { name: 'Me apunto' }).click();
    await page.getByRole('dialog', { name: 'Comparte tu reto' }).getByRole('button', { name: 'Cerrar' }).click();
    // Joined in December: it starts on January 1.
    await expect(top).toContainText('Empieza el 1 de enero');
    await expect(top.getByRole('button', { name: 'Me apunto' })).toHaveCount(0);
});

test('featured: no January challenge in other months', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-03-10T10:00:00') });
    await onboard(page);
    await startPlan(page);
    await expect(page.getByRole('button', { name: 'Empezar entreno' })).toBeVisible();
    await expect(page.getByText('Reto 21 días')).toHaveCount(0);
});

test('weekly ranking with the people I follow', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const upserts: unknown[] = [];
    await page.route(/http:\/\/ai\.test\/rest\/v1\/(rpc\/friends_week|weekly_stats)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (req.url().includes('weekly_stats')) {
            upserts.push(req.postDataJSON());
            return route.fulfill({ status: 201, headers: cors, json: [] });
        }
        return route.fulfill({ headers: cors, json: [
            { user_id: 'leo', name: 'Leo', avatar_path: null, avatar_updated: null, workouts: 5, minutes: 240, steps: 30000, me: false },
            { user_id: 'ana', name: 'Ana', avatar_path: null, avatar_updated: null, workouts: 1, minutes: 300, steps: 80000, me: false },
            { user_id: ME, name: 'Sebas', avatar_path: null, avatar_updated: null, workouts: 3, minutes: 100, steps: 1000, me: true },
        ] });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    // This week's totals go up for the ranking.
    await expect.poll(() => upserts.length).toBeGreaterThan(0);
    expect(upserts[0]).toMatchObject({ user_id: ME, workouts: 0, minutes: 0, steps: 0 });

    await page.goto('/#/comunidad/ranking');
    const names = () => page.locator('main ol, ol').first().getByRole('listitem').allInnerTexts();
    await expect(page.getByRole('heading', { name: 'Ranking semanal' })).toBeVisible();
    await expect.poll(async () => (await names()).map(n => n.replace(/\s+/g, ' ').trim())).toEqual(['🥇 L Leo 5', '🥈 S Tú 3', '🥉 A Ana 1']);
    await page.getByRole('radio', { name: 'Pasos' }).click();
    await expect.poll(async () => (await names())[0]).toContain('Ana');
});

test('30-day challenges: join, progress on the home screen, leaderboard and leaving', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await page.getByRole('link', { name: /^Retos/ }).click();
    await expect(page.getByRole('heading', { name: 'Retos', exact: true })).toBeVisible();

    const workouts = page.getByRole('article', { name: '12 entrenamientos' });
    await workouts.getByRole('button', { name: 'Unirme' }).click();
    await expect(page.getByText('¡Te uniste al reto! Tienes 30 días.')).toBeVisible();
    await expect(workouts.getByText('0 de 12')).toBeVisible();
    await expect(workouts.getByText('Quedan 30 días')).toBeVisible();

    // Without an account, the leaderboard asks for one.
    await workouts.getByRole('button', { name: 'Clasificación' }).click();
    await expect(page.getByText('Crea una cuenta para aparecer en la clasificación.')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();

    // The home screen shows it.
    await page.goto('/#/');
    await expect(page.getByText('12 entrenamientos · 0 de 12')).toBeVisible();

    await page.goto('/#/retos');
    await page.getByRole('article', { name: '12 entrenamientos' }).getByRole('button', { name: 'Salir del reto' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Salir del reto' }).click();
    await expect(page.getByRole('article', { name: '12 entrenamientos' }).getByRole('button', { name: 'Unirme' })).toBeVisible();
});

test('nutrition: shopping list of a free plan, checked as you shop', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await goPremium(page);
    await page.goto('/#/nutricion/planes');
    await page.getByRole('link', { name: 'Lista de compras' }).click();
    await expect(page.getByRole('heading', { name: 'Lista de compras' })).toBeVisible();
    await expect(page.getByText('Para una semana repitiendo los días del plan, con tus porciones.')).toBeVisible();
    const total = await page.getByRole('checkbox').count();
    expect(total).toBeGreaterThan(8);
    await expect(page.getByRole('heading', { name: /Huevos y lácteos/ })).toBeVisible();

    const first = page.getByRole('checkbox').first();
    await first.click();
    await expect(first).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText(`Te faltan ${total - 1} cosas`)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('checkbox').first()).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Desmarcar todo' }).click();
    await expect(page.getByText(`Te faltan ${total} cosas`)).toBeVisible();
});

test('movement: a walk of the walking plan with GPS, a ride by hand, steps and sleep', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 40.4168, longitude: -3.7038, accuracy: 5 });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: /pasos hoy/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Actividad', exact: true })).toBeVisible();
    await expect(page.getByLabel('0 pasos hoy')).toBeVisible();

    // A walking plan, and its first walk recorded with the GPS.
    await page.getByRole('button', { name: /¿Solo quieres caminar\?/ }).click();
    await page.getByRole('button', { name: /Empieza a caminar/ }).click();
    await expect(page.getByText('Semana 1 de 4')).toBeVisible();
    await expect(page.getByText('Caminata 1: 15 minutos')).toBeVisible();
    await expect(page.getByText('de 5000')).toBeVisible(); // the plan's step goal
    await page.getByRole('button', { name: 'Empezar caminata' }).click();
    await expect(page.getByText('Meta: 15 minutos')).toBeVisible();
    await expect(page.getByText('GPS listo')).toBeVisible();
    // About 27 m north at a walking pace (3.3 m a second); faster would be a GPS jump.
    for (let i = 1; i <= 8; i++) {
        await page.waitForTimeout(1100);
        await context.setGeolocation({ latitude: 40.4168 + i * 0.00003, longitude: -3.7038, accuracy: 5 });
    }
    await expect(page.getByLabel(/Distancia: 0\.0[23] km/)).toBeVisible();
    await page.getByRole('button', { name: 'Terminar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
    // Saved, but a few seconds of a 15-minute walk don't count for the plan.
    await expect(page.getByText('Guardado. Para que cuente en tu plan, camina al menos el 80 % de los 15 min.')).toBeVisible();
    await expect(page.getByText('0 de 3 caminatas esta semana', { exact: false }).or(page.getByLabel('0 de 3 caminatas esta semana'))).toBeVisible();
    await expect(page.getByText(/0,0[23] km/).first()).toBeVisible();
    // Without a step counter, the walk's steps count for the day (27 m / 74.7 cm ≈ 36).
    await expect(page.getByLabel(/^[23]\d pasos hoy$/)).toBeVisible();

    // A ride typed in, in km.
    await page.getByRole('button', { name: 'Añadir a mano' }).click();
    const sheet = page.getByRole('dialog', { name: 'Añadir a mano' });
    await sheet.getByRole('radio', { name: 'Bicicleta' }).click();
    await sheet.getByLabel('Distancia (km)').fill('12,5');
    await sheet.getByLabel('Minutos').fill('40');
    await sheet.getByRole('button', { name: 'Guardar' }).click();
    // Today's list under the steps ring and the history both show it.
    await expect(page.getByRole('list', { name: 'Hoy' }).getByText(/12,50 km/)).toBeVisible();
    await expect(page.getByText('12,50 km').last()).toBeVisible();
    await expect(page.getByText(/18,8 km\/h/)).toBeVisible();

    // Sleep typed in.
    await page.getByRole('button', { name: 'Anotar sueño' }).click();
    const sleep = page.getByRole('dialog', { name: 'Anotar sueño' });
    await sleep.getByLabel('Me dormí').fill('23:30');
    await sleep.getByLabel('Me desperté').fill('07:00');
    await expect(sleep.getByText('7,5 h')).toBeVisible();
    await sleep.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('¡Buen descanso!', { exact: false })).toBeVisible();

    // Everything stays.
    await page.reload();
    await expect(page.getByText('12,50 km').last()).toBeVisible();
    await expect(page.getByText('7,5 h').first()).toBeVisible();
});

test('AI personal trainer (Premium): chat with the plan as context and a routine saved from AI', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    const reports: Record<string, unknown>[] = [];
    await mockAi(page, calls, { premium: true, reports });
    await onboard(page);
    await startPlan(page);
    await openAiTrainer(page);
    await expect(page.getByRole('heading', { name: /Entrenador IA/ })).toBeVisible();

    await page.getByRole('button', { name: '¿Qué entreno hoy y con cuánto peso?' }).click();
    await expect(page.getByText('Hoy toca Cuerpo completo A: sentadilla 3×6–10 con 80 kg.')).toBeVisible();
    const chat = calls.find(c => c.action === 'trainer') as { context: { goal: string; level: string; setup: string; plan: string; history: string }; messages: unknown[] };
    expect(chat.context).toMatchObject({ goal: 'musculo', level: 'intermedio', setup: 'gimnasio' });
    expect(chat.context.plan).toContain('Cuerpo completo A');
    expect(chat.context.history).toContain('Workouts logged: 0');
    expect(chat.messages).toEqual([{ role: 'user', text: '¿Qué entreno hoy y con cuánto peso?' }]);

    // Answers can be reported.
    await page.getByRole('button', { name: 'Reportar esta respuesta' }).click();
    const report = page.getByRole('dialog', { name: 'Reportar respuesta de la IA' });
    await report.getByRole('radio', { name: /Incorrecta/ }).click();
    await report.getByRole('button', { name: 'Enviar reporte' }).click();
    await expect.poll(() => reports.length).toBe(1);
    expect(reports[0]).toMatchObject({ kind: 'trainer' });

    // A routine from AI, saved to "my routines".
    await page.getByRole('button', { name: /Crear rutina con IA/ }).click();
    await page.getByLabel('¿Qué rutina quieres?').fill('30 minutos de pierna');
    await page.getByRole('button', { name: 'Crear rutina', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Pierna express')).toBeVisible();
    await expect(dialog.getByText('Hip thrust')).toBeVisible();
    const routine = calls.find(c => c.action === 'routine') as { text: string; exercises: { id: string }[] };
    expect(routine.text).toBe('30 minutos de pierna');
    expect(routine.exercises.map(e => e.id)).toContain('prensa');
    await dialog.getByRole('button', { name: 'Guardar en mis rutinas' }).click();
    await expect(page.getByText('Rutina guardada: Pierna express')).toBeVisible();
    await expect(page.getByRole('link', { name: /Pierna express/ })).toBeVisible();
});

test('ai permission: asked before the first question, nothing sent on "no", asked once on "yes"', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls, { premium: true });
    await onboard(page);
    await startPlan(page);
    await openAiTrainer(page);

    await page.getByRole('button', { name: '¿Qué entreno hoy y con cuánto peso?' }).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask.getByText('Antes de usar la IA')).toBeVisible();
    await expect(ask.getByText(/Anthropic/)).toBeVisible();
    await ask.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByText('Sin tu permiso no podemos usar la IA.', { exact: false })).toBeVisible();
    expect(calls.filter(c => c.action === 'trainer')).toEqual([]);

    await page.getByRole('button', { name: '¿Qué entreno hoy y con cuánto peso?' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, acepto' }).click();
    await expect(page.getByText('Hoy toca Cuerpo completo A: sentadilla 3×6–10 con 80 kg.')).toBeVisible();
    expect(calls.filter(c => c.action === 'trainer')).toHaveLength(1);
    expect(await page.evaluate(() => localStorage.getItem('fitness-life:ai-consent'))).toBe('1');
});

test('promo: Premium free for everyone until January 15, no paywall, and the server can end it', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-20T10:00:00'));
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let until: string | null = '2027-01-16T04:59:59Z';
    await mockAi(page, []);
    await page.route(/http:\/\/ai\.test\/rest\/v1\/app_config/, route => route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: cors })
        : route.fulfill({ headers: cors, json: [{ value: until }] }));
    await onboard(page);
    await startPlan(page);
    // Home: the message, for a guest without an account.
    const card = page.getByTestId('promo-card');
    await expect(card).toContainText('Premium gratis hasta el 15 de enero, sin tarjeta');
    // The Premium page: the promotion instead of plans to buy.
    await card.click();
    await expect(page.getByTestId('promo-card')).toContainText('No tienes que suscribirte ni poner tarjeta');
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Suscribirme|Empezar/ })).toHaveCount(0);
    // Premium features are open: the AI trainer has no paywall.
    await page.goto('/#/');
    await openAiTrainer(page);
    await expect(page.getByLabel('Pregúntale a tu entrenador…')).toBeVisible();
    await expect(page.getByText(/Tu entrenador personal con IA es parte de Premium/)).toHaveCount(0);
    // The server ends the promotion: back to the normal subscription.
    until = null;
    await page.goto('/#/');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('promo-card')).toHaveCount(0);
    await page.goto('/#/premium');
    await expect(page.getByRole('radiogroup')).toBeVisible();
});

test('the AI trainer is Premium-only', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls);
    await onboard(page);
    await startPlan(page);
    await openAiTrainer(page);
    await expect(page.getByText(/Tu entrenador personal con IA es parte de Premium/)).toBeVisible();
    await expect(page.getByLabel('Pregúntale a tu entrenador…')).toHaveCount(0);
});

test('free users try each AI feature before the paywall', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls, { trials: { chat: { used: 2, limit: 5 }, trainer: { used: 10, limit: 10 }, photo: { used: 0, limit: 3 }, estimate: { used: 0, limit: 3 } } });
    await onboard(page);
    await startPlan(page);
    // The nutrition coach: three questions left this month.
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await expect(page.getByLabel('Escribe tu pregunta')).toBeVisible();
    await expect(page.getByText('Prueba gratis: te quedan 3 de 5 este mes.')).toBeVisible();
    // The meal photo with AI: 3 free tries before the paywall.
    await page.getByRole('button', { name: 'Añadir comida' }).click();
    await page.getByRole('tab', { name: 'Con IA' }).click();
    await expect(page.getByRole('dialog').getByText('Prueba gratis: te quedan 3 de 3 este mes.')).toBeVisible();
    await expect(page.getByRole('dialog').getByText(/Es parte de Premium/)).toHaveCount(0);
    await page.keyboard.press('Escape');
    // The trainer's tries are used up: Premium, saying why.
    await openAiTrainer(page);
    await expect(page.getByText(/Ya usaste tus 10 preguntas gratis de este mes/)).toBeVisible();
    await expect(page.getByLabel('Pregúntale a tu entrenador…')).toHaveCount(0);
});

test('free users: AI is Premium-only, with yearly and monthly plans', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls);
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    // The coach shows what Premium unlocks instead of the chat.
    await expect(page.getByText(/Pregúntale qué comer según tu objetivo/)).toBeVisible();
    await expect(page.getByText('4,99 US$/mes o 39,99 US$/año').first()).toBeVisible();
    await expect(page.getByLabel('Escribe tu pregunta')).toHaveCount(0);

    // Meals open by hand; the AI tab leads to Premium.
    await page.getByRole('button', { name: 'Añadir comida' }).click();
    await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Con IA' }).click();
    await expect(page.getByText(/Es parte de Premium/)).toBeVisible();
    await page.getByRole('dialog').getByRole('link', { name: 'Desbloquear con Premium' }).click();

    await expect(page.getByRole('heading', { name: 'Fitness Life Premium' })).toBeVisible();
    const yearly = page.getByRole('radio', { name: /Anual/ });
    await expect(yearly).toHaveAttribute('aria-checked', 'true');
    await expect(yearly).toContainText('39,99 US$');
    await expect(yearly).toContainText('Ahorra 33%');
    await expect(yearly).toContainText('Solo 3,33 US$/mes');
    await expect(page.getByText(/Suscripción anual de 39,99\sUS\$/)).toBeVisible();
    await page.getByRole('radio', { name: /Mensual/ }).click();
    await expect(page.getByText(/Suscripción mensual de 4,99\sUS\$/)).toBeVisible();
    await expect(page.getByRole('row', { name: /Coach de nutrición con IA/ }).getByLabel('No incluido')).toBeVisible();
    await expect(page.getByText(/hasta 300 consultas de IA al mes/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Términos de uso' })).toHaveAttribute('href', './legal.html#terminos');

    // No store reachable in tests: the purchase fails gracefully.
    await page.getByRole('button', { name: 'Suscribirme' }).click();
    await expect(page.getByText('No se pudo completar. Inténtalo de nuevo.')).toBeVisible();
    expect(calls).toHaveLength(0); // free users never reach the AI

    // Settings links to Premium too.
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: /Fitness Life Premium/ }).click();
    await expect(page.getByRole('button', { name: 'Restaurar compras' })).toBeVisible();
});

// A Premium status the store no longer confirms: the server still says no.
test('AI refused by the server opens Premium and keeps the question', async ({ page }) => {
    await mockAi(page, []);
    await onboard(page);
    await startPlan(page);
    await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('fitness-life:v1')!);
        s.premium = { active: true, expiresAt: null, willRenew: false, manageUrl: null, checkedAt: new Date().toISOString() };
        localStorage.setItem('fitness-life:v1', JSON.stringify(s));
    });
    await page.reload();
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await page.getByRole('button', { name: '¿Qué ceno para llegar a mi proteína?' }).click();
    await expect(page.getByRole('heading', { name: 'Fitness Life Premium' })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).click();
    await expect(page.getByLabel('Escribe tu pregunta')).toHaveValue('¿Qué ceno para llegar a mi proteína?');
});

test('food table: a packaged food by its barcode (Open Food Facts)', async ({ page }) => {
    const asked: string[] = [];
    await page.route('https://world.openfoodfacts.org/**', route => {
        asked.push(route.request().url());
        if (route.request().url().includes('/00000000.json')) return route.fulfill({ status: 404, json: { status: 0 } });
        return route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            json: { status: 1, product: {
                product_name: 'Greek yogurt', product_name_es: 'Yogur griego natural', brands: 'Lala', serving_quantity: 150, serving_quantity_unit: 'g',
                nutriments: { 'energy-kcal_100g': 97, proteins_100g: 9, carbohydrates_100g: 4, fat_100g: 5, fiber_100g: 0 },
            } },
        });
    });
    await onboard(page);
    await startPlan(page);
    await goPremium(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await page.getByRole('link', { name: 'Escanear código de barras' }).click();
    await expect(page.getByRole('heading', { name: 'Tabla de alimentos' })).toBeVisible();
    // On the web the number is typed (the phone apps open the camera).
    const sheet = page.getByRole('dialog', { name: 'Escribir el número del código' });
    await sheet.getByLabel('Número del código de barras').fill('00000000');
    await sheet.getByRole('button', { name: 'Buscar producto' }).click();
    await expect(page.getByText('No encontramos ese producto. Búscalo en la lista o anótalo a mano.')).toBeVisible();
    await sheet.getByLabel('Número del código de barras').fill('7501055300075');
    await sheet.getByRole('button', { name: 'Buscar producto' }).click();

    const food = page.getByRole('dialog', { name: 'Yogur griego natural' });
    await expect(food.getByText('Lala · Datos de Open Food Facts')).toBeVisible();
    await expect(food.getByRole('radio', { name: '1 porción (150 g)' })).toHaveAttribute('aria-checked', 'true');
    await expect(food.getByText('146 kcal')).toBeVisible();
    await food.getByRole('button', { name: 'Añadir a mis comidas de hoy' }).click();
    await expect(page.getByText('Comida añadida')).toBeVisible();
    expect(asked.at(-1)).toContain('/api/v2/product/7501055300075.json?fields=');
});

test('food table: search, filter, details and add to today', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await page.getByRole('link', { name: /Ver los \d+ alimentos/ }).click();
    await expect(page.getByRole('heading', { name: 'Tabla de alimentos' })).toBeVisible();

    // Fish only.
    await page.getByRole('radio', { name: /Pescados y mariscos/ }).click();
    await expect(page.getByRole('button', { name: /Salmón cocido/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Huevo entero/ })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Todos' }).click();

    // Accents and case don't matter.
    await page.getByLabel('Buscar alimento (huevo, pollo, arroz…)').fill('HUEVO');
    await page.getByRole('button', { name: /Huevo entero/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Huevo entero' });
    await expect(sheet).toContainText('72 kcal');
    await expect(sheet.getByText('6,3 g')).toBeVisible();
    await expect(sheet.getByText('Bajo en carbohidratos')).toBeVisible();
    await sheet.getByRole('radio', { name: '100 g' }).click();
    await expect(sheet).toContainText('143 kcal');
    await sheet.getByRole('button', { name: 'Añadir a mis comidas de hoy' }).click();

    await page.getByRole('button', { name: 'Volver' }).click();
    await expect(page.getByText('Huevo entero (100 g)')).toBeVisible();
    await expect(page.getByText('143 kcal').first()).toBeVisible();
});

// The catalog, Open Food Facts and USDA, through a fake backend.
const mockFoods = async (page: Page, opts: { catalog?: Record<string, unknown>[] | ((query: string) => Record<string, unknown>[]); usda?: Record<string, unknown>[]; pending?: Record<string, unknown>[] } = {}) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const calls: { name: string; body: Record<string, unknown> }[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/rpc\/food_\w+|functions\/v1\/foods)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const name = req.url().match(/(food_\w+|foods)(?:\?|$)/)![1];
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        calls.push({ name, body });
        if (name === 'food_search') return route.fulfill({ headers: cors, json: typeof opts.catalog === 'function' ? opts.catalog(String(body.p_query)) : opts.catalog ?? [] });
        if (name === 'food_create') return route.fulfill({ headers: cors, json: 'user:new1' });
        if (name === 'food_pending') return route.fulfill({ headers: cors, json: opts.pending ?? [] });
        if (name === 'foods' && body.action === 'usda') return route.fulfill({ headers: cors, json: { foods: opts.usda ?? [] } });
        if (name === 'foods') return route.fulfill({ headers: cors, json: { food: {} } });
        return route.fulfill({ status: 204, headers: cors });
    });
    return calls;
};
const catalogRow = (over: Record<string, unknown>) => ({
    id: 'user:1', source: 'user', barcode: null, name: 'Cachapa con queso de mano', lang: 'es', brand: '', category: 'dishes',
    kcal: 230, protein: 9, carbs: 30, fat: 8, fiber: 2, portion_grams: 250, portion_label: '1 cachapa', dish: true, status: 'approved', ...over,
});
const openFoods = async (page: Page) => {
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await page.getByRole('link', { name: /Ver los \d+ alimentos/ }).click();
    await expect(page.getByRole('heading', { name: 'Tabla de alimentos' })).toBeVisible();
};

test('food search: the table, our catalog, then Open Food Facts and USDA; a food picked outside is saved', async ({ page }) => {
    await mockAccount(page, { row: null, pushed: [] });
    const calls = await mockFoods(page, {
        // Lots of chicken in the catalog; one cachapa.
        catalog: query => (query === 'pollo' ? ['a', 'b', 'c'].map(x => catalogRow({ id: `user:${x}`, name: `Pollo guisado ${x}` })) : [catalogRow({})]),
        usda: [catalogRow({ id: 'usda:2345', source: 'usda', name: 'Corn cakes, arepa style', lang: 'en', category: 'other', kcal: 200, protein: 5, carbs: 35, fat: 4.5, portion_grams: 100, portion_label: '100 g', dish: false })],
    });
    const searched: string[] = [];
    await page.route('https://world.openfoodfacts.org/cgi/**', route => {
        searched.push(route.request().url());
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { products: [{
            code: '7591234567890', product_name: 'Harina para cachapas', brands: 'P.A.N.', serving_quantity: 50, serving_quantity_unit: 'g',
            nutriments: { 'energy-kcal_100g': 360, proteins_100g: 7, carbohydrates_100g: 78, fat_100g: 2, fiber_100g: 3 },
        }] } });
    });
    await onboard(page);
    await startPlan(page);
    await openFoods(page);

    await page.getByLabel('Buscar alimento (huevo, pollo, arroz…)').fill('cachapa');
    // The app's own home dish first, then the community's, then the open databases (few results: asked on their own).
    await expect(page.getByRole('button', { name: /^Cachapa .*Platos caseros|^Cachapa/ }).first()).toBeVisible();
    const community = page.getByRole('button', { name: /Cachapa con queso de mano.*Comunidad Fitness Life/ });
    const off = page.getByRole('button', { name: /Harina para cachapas.*P\.A\.N\. · Datos de Open Food Facts/ });
    const usda = page.getByRole('button', { name: /Corn cakes, arepa style.*Datos de USDA/ });
    await expect(community).toBeVisible();
    await expect(off).toBeVisible();
    await expect(usda).toBeVisible();
    expect(searched[0]).toContain('search_terms=cachapa');
    expect(calls.find(c => c.name === 'foods')?.body).toEqual({ action: 'usda', query: 'cachapa' });

    // A product from Open Food Facts: logged, and saved into our catalog for everyone.
    await off.click();
    const sheet = page.getByRole('dialog', { name: 'Harina para cachapas' });
    await expect(sheet.getByText('P.A.N. · Datos de Open Food Facts')).toBeVisible();
    await expect(sheet.getByRole('radio', { name: '1 porción (50 g)' })).toHaveAttribute('aria-checked', 'true');
    await sheet.getByRole('button', { name: 'Añadir a mis comidas de hoy' }).click();
    await expect.poll(() => calls.find(c => c.name === 'foods' && c.body.action === 'save')?.body).toEqual({ action: 'save', source: 'off', code: '7591234567890', lang: 'es' });

    // From the catalog: it ranks higher next time.
    await community.click();
    await page.getByRole('dialog', { name: 'Cachapa con queso de mano' }).getByRole('button', { name: 'Añadir a mis comidas de hoy' }).click();
    await expect.poll(() => calls.find(c => c.name === 'food_used')?.body).toEqual({ p_id: 'user:1' });

    // Plenty found in the table: the open databases only when asked.
    searched.length = 0;
    await page.getByLabel('Buscar alimento (huevo, pollo, arroz…)').fill('pollo');
    await expect(page.getByRole('button', { name: 'Buscar en Open Food Facts y USDA' })).toBeVisible();
    expect(searched).toHaveLength(0);
});

test('create food: a home dish the person adds, used at once and sent for review; the team approves it', async ({ page }) => {
    await mockAccount(page, { row: null, pushed: [] });
    const calls = await mockFoods(page, {
        pending: [catalogRow({ id: 'user:p1', name: 'Arepa reina pepiada', kcal: 200, protein: 10, carbs: 22.5, fat: 7.5, portion_grams: 200, portion_label: '1 arepa', status: 'pending', created_at: '2027-01-10T10:00:00Z' })],
    });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await page.route(/http:\/\/ai\.test\/rest\/v1\/app_admins/, route => route.fulfill({ headers: cors, json: { user_id: '00000000-0000-0000-0000-0000000000aa' } }));
    await signUpWithAccount(page);
    await openFoods(page);

    await page.getByLabel('Buscar alimento (huevo, pollo, arroz…)').fill('Arepa reina pepiada');
    await expect(page.getByText('No encontramos ese alimento. Prueba con otro nombre.')).toBeVisible();
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Crear alimento o plato' });
    await expect(form.getByRole('radio', { name: 'Plato casero' })).toHaveAttribute('aria-checked', 'true');
    await expect(form.getByLabel('Nombre')).toHaveValue('Arepa reina pepiada');
    await form.getByLabel('Porción', { exact: true }).fill('1 arepa');
    await form.getByLabel('Gramos de la porción').fill('200');
    await form.getByLabel('Calorías').fill('700');
    await form.getByLabel('Proteína').fill('20');
    await form.getByLabel('Carbohidratos').fill('45');
    await form.getByLabel('Grasa').fill('15');
    // The values must add up (4/4/9 kcal per gram).
    await expect(form.getByRole('alert')).toHaveText('Las calorías no cuadran con los macros. Revisa los números.');
    await form.getByLabel('Calorías').fill('400');
    await expect(form.getByRole('alert')).toHaveCount(0);
    await form.getByRole('button', { name: 'Guardar alimento' }).click();
    await expect(page.getByText('¡Guardado! Ya puedes usarlo. Lo revisaremos para que lo vean todos.')).toBeVisible();
    expect(calls.find(c => c.name === 'food_create')?.body).toEqual({
        p_name: 'Arepa reina pepiada', p_brand: '', p_category: 'dishes', p_kcal: 200, p_protein: 10, p_carbs: 22.5, p_fat: 7.5, p_fiber: 0,
        p_portion_grams: 200, p_portion_label: '1 arepa', p_dish: true, p_lang: 'es',
    });

    // Theirs at once, on this phone.
    const sheet = page.getByRole('dialog', { name: 'Arepa reina pepiada' });
    await expect(sheet.getByText('Creado por ti')).toBeVisible();
    await expect(sheet.getByRole('radio', { name: '1 arepa (200 g)' })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet).toContainText('400 kcal');
    await sheet.getByRole('button', { name: 'Añadir a mis comidas de hoy' }).click();
    await expect(page.getByRole('button', { name: /Arepa reina pepiada.*Creado por ti/ })).toBeVisible();

    // The team reviews it in Settings.
    await page.goto('/#/ajustes');
    await page.getByRole('link', { name: /Alimentos por revisar/ }).click();
    const card = page.getByRole('listitem').filter({ hasText: 'Arepa reina pepiada' });
    await expect(card).toContainText('1 arepa (200 g): 400 kcal');
    await card.getByRole('button', { name: 'Aprobar Arepa reina pepiada' }).click();
    await expect(page.getByText('Aprobado: Arepa reina pepiada')).toBeVisible();
    await expect(page.getByText('No hay alimentos por revisar.')).toBeVisible();
    expect(calls.find(c => c.name === 'food_review')?.body).toEqual({ p_id: 'user:p1', p_approve: true });
});

// Fake Supabase Auth and the cloud copy table.
const mockAccount = async (page: Page, cloud: { row: Record<string, unknown> | null; pushed: Record<string, unknown>[] }) => {
    await page.route('https://api.revenuecat.com/**', route => route.abort());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const user = {
        id: '00000000-0000-0000-0000-0000000000aa', aud: 'authenticated', role: 'authenticated', email: 'sebas@example.com', is_anonymous: false,
        app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [{ id: 'i1', provider: 'email' }],
        created_at: '2026-10-08T10:00:00Z',
    };
    const session = () => ({ access_token: 'token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user });
    await page.route('http://ai.test/**', async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('/auth/v1/settings')) return route.fulfill({ headers: cors, json: { external: { email: true, google: true, facebook: true, apple: false } } });
        // Anonymous sign-in (a sign-up without e-mail) gets an anonymous user, like Supabase.
        if (url.includes('/auth/v1/signup') && !(req.postDataJSON() as { email?: string } | null)?.email) {
            return route.fulfill({ headers: cors, json: { ...session(), user: { ...user, id: '00000000-0000-0000-0000-0000000000bb', email: null, is_anonymous: true, app_metadata: { provider: 'anonymous' }, identities: [] } } });
        }
        if (url.includes('/auth/v1/signup') || url.includes('/auth/v1/token')) return route.fulfill({ headers: cors, json: session() });
        if (url.includes('/rest/v1/user_data')) {
            if (req.method() === 'GET') return route.fulfill({ headers: cors, json: cloud.row ? [cloud.row] : [] });
            cloud.pushed.push(req.postDataJSON());
            return route.fulfill({ status: 201, headers: cors, body: '' });
        }
        if (url.includes('/functions/v1/nutrition-coach')) return route.fulfill({ headers: cors, json: { usage: { used: 0, limit: 0, premium: false } } });
        return route.fulfill({ status: 404, headers: cors, body: '' });
    });
};

test('a new account can start from scratch instead of keeping this phone\'s data', async ({ page }) => {
    const cloud: { row: Record<string, unknown> | null; pushed: Record<string, unknown>[] } = { row: null, pushed: [] };
    await mockAccount(page, cloud);
    await onboard(page);
    await startPlan(page);
    // This phone already has a workout.
    await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('fitness-life:v1')!);
        const at = new Date(Date.now() - 3600_000).toISOString();
        s.sessions = [{ id: 'old', routineId: null, routineName: 'Entreno libre', startedAt: at, endedAt: new Date().toISOString(),
            sets: [{ id: 'x', exerciseId: 'press-banca', setIndex: 1, weightKg: 60, reps: 10, completedAt: at }] }];
        localStorage.setItem('fitness-life:v1', JSON.stringify(s));
    });
    await page.reload();
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('link', { name: /Crear cuenta o iniciar sesión/ }).click();
    await page.getByLabel('Correo electrónico').fill('sebas@example.com');
    await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    // The account is new and the phone has a plan: the user chooses.
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText('Tu cuenta es nueva')).toBeVisible();
    await dialog.getByRole('button', { name: 'Empezar de cero' }).click();
    await expect(page.getByRole('heading', { name: 'Tu plan de fuerza en 1 minuto' })).toBeVisible();
});

test('account: sign up, cloud copy, and sign in on another phone', async ({ page, browser }) => {
    const cloud: { row: Record<string, unknown> | null; pushed: Record<string, unknown>[] } = { row: null, pushed: [] };
    await mockAccount(page, cloud);
    // The questions first; once the plan is ready, the account saves it.
    await onboard(page);
    await page.getByRole('button', { name: 'Empezar con este plan' }).click();
    await expect(page.getByRole('heading', { name: 'Guarda tu plan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar con Facebook' })).toBeVisible();
    await page.getByLabel('Correo electrónico').fill('sebas@example.com');
    await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    // The plan just made goes to the new account, without asking anything.
    await expect(page.getByRole('link', { name: 'Ajustes', exact: true })).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await expect(page.getByText('sebas@example.com').first()).toBeVisible();
    await expect(page.getByText('Sesión iniciada con correo')).toBeVisible();

    // The data goes to the account a moment later.
    await expect.poll(() => cloud.pushed.length, { timeout: 10_000 }).toBeGreaterThan(0);
    const pushed = cloud.pushed.at(-1)! as { user_id: string; data: { profile: unknown; routines: unknown[] }; updated_at: string };
    expect(pushed.user_id).toBe('00000000-0000-0000-0000-0000000000aa');
    expect(pushed.data.profile).toBeTruthy();
    expect(pushed.data.routines.length).toBeGreaterThan(0);

    // Signing out keeps the data in the account and leaves this phone clean.
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page.getByText('Sesión cerrada')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: /Entrena con un plan/ })).toBeVisible();

    // Another phone: sign in and the plan comes back, no questions.
    const other = await (await browser.newContext({ locale: 'es-ES' })).newPage();
    const cloud2 = { row: { data: pushed.data, updated_at: pushed.updated_at }, pushed: [] };
    await mockAccount(other, cloud2);
    await other.goto('/');
    await other.getByRole('button', { name: '¿Ya tienes cuenta? Inicia sesión' }).click();
    await expect(other.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
    await other.getByLabel('Correo electrónico').fill('sebas@example.com');
    await other.getByLabel('Contraseña', { exact: true }).fill('secreto123');
    await other.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(other.getByRole('heading', { name: '0 de 3 entrenos esta semana' })).toBeVisible();
    await other.close();
});

test('meal from a photo (Premium) and a profile picture', async ({ page }) => {
    const calls: Record<string, unknown>[] = [];
    await mockAi(page, calls, { premium: true });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();

    await page.getByRole('button', { name: 'Añadir comida' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog').getByRole('button', { name: 'Galería' }).click();
    await (await chooser).setFiles(fixture('meal.jpg'));
    await expect(page.getByRole('img', { name: 'Foto de tu comida' })).toBeVisible();
    await page.getByLabel('Detalles (opcional)').fill('con aceite');
    await page.getByRole('button', { name: 'Calcular con IA' }).click();
    await expect(page.getByText('Desayuno de huevos')).toBeVisible();
    const photoCall = calls.at(-1) as { action: string; mediaType: string; image: string; text: string };
    expect(photoCall).toMatchObject({ action: 'photo', mediaType: 'image/jpeg', text: 'con aceite' });
    expect(photoCall.image.length).toBeGreaterThan(500);
    await page.getByRole('dialog').getByRole('button', { name: 'Añadir' }).click();
    await expect(page.getByText('Desayuno de huevos')).toBeVisible();

    // Profile picture: shown in Ajustes and on Inicio.
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('button', { name: 'Foto de perfil' }).click();
    const chooser2 = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Elegir de la galería' }).click();
    await (await chooser2).setFiles(fixture('face.jpg'));
    await expect(page.getByText('Foto de perfil actualizada')).toBeVisible();
    await expect(page.locator('img[src^="data:image/jpeg"]').first()).toBeVisible();
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.locator('header img[src^="data:image/jpeg"]')).toBeVisible();
});

test('community: read, like, comment and post', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const sent: { url: string; method: string; body: unknown }[] = [];
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const posts = [{
        id: 'p1', body: '¡Nuevo récord en sentadilla! 100 kg', image_path: null, created_at: new Date(Date.now() - 3600_000).toISOString(),
        user_id: 'ana', author: { name: 'Ana', avatar_path: null, updated_at: '2026-10-08T10:00:00Z' },
        community_likes: [{ count: 2 }], community_comments: [{ count: 1 }],
    }];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/community_|storage\/v1\/|functions\/v1\/community-push)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (req.method() !== 'GET') {
            sent.push({ url, method: req.method(), body: req.postData() ? (() => { try { return req.postDataJSON(); } catch { return null; } })() : null });
            if (url.includes('community-push')) return route.fulfill({ headers: cors, json: { sent: 1 } });
            if (url.includes('community_comments')) return route.fulfill({ status: 201, headers: cors, json: { id: 'c2' } });
            return route.fulfill({ status: url.includes('/storage/') ? 200 : 201, headers: cors, json: url.includes('/storage/') ? { Key: 'k' } : [] });
        }
        // Like the real database: posts and profiles are linked directly and
        // through likes and comments, so the author embed must name its key.
        if (/author:community_profiles\(/.test(decodeURIComponent(url))) {
            return route.fulfill({ status: 300, headers: cors, json: { code: 'PGRST201', message: "Could not embed because more than one relationship was found for 'community_posts' and 'community_profiles'" } });
        }
        if (url.includes('community_posts')) return route.fulfill({ headers: cors, json: posts });
        if (url.includes('community_likes')) return route.fulfill({ headers: cors, json: [] });
        if (url.includes('community_comments')) {
            return route.fulfill({ headers: cors, json: [{ id: 'c1', body: '¡Bestia!', created_at: new Date().toISOString(), user_id: 'leo', author: { name: 'Leo', avatar_path: null, updated_at: '2026-10-08T10:00:00Z' } }] });
        }
        return route.fulfill({ headers: cors, json: [] });
    });

    // Without an account: read only.
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();
    await expect(page.getByText('¡Nuevo récord en sentadilla! 100 kg')).toBeVisible();
    await expect(page.getByText('Únete a la comunidad')).toBeVisible();

    // Sign up from there.
    await page.getByRole('link', { name: 'Crear cuenta o iniciar sesión' }).click();
    await page.getByRole('button', { name: '¿No tienes cuenta? Créala gratis' }).click();
    await page.getByLabel('Correo electrónico').fill('sebas@example.com');
    await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    // The new account keeps the plan this phone already has, without asking.
    await expect(page.getByRole('link', { name: 'Crear cuenta o iniciar sesión' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();

    // Like.
    const like = page.getByRole('button', { name: 'Me gusta' });
    await expect(like).toContainText('2');
    await like.click();
    await expect(like).toContainText('3');
    await expect.poll(() => sent.some(r => r.url.includes('community_likes') && r.method === 'POST')).toBe(true);
    // Ana hears about it.
    await expect.poll(() => sent.find(r => r.url.includes('community-push'))?.body).toEqual({ kind: 'like', postId: 'p1' });

    // Comment (the rules are accepted once).
    await page.getByRole('button', { name: 'Comentarios' }).click();
    await expect(page.getByText('¡Bestia!')).toBeVisible();
    await page.getByLabel('Escribe un comentario…').fill('¡Vamos!');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Normas de la comunidad' })).toBeVisible();
    await page.getByRole('button', { name: 'Acepto' }).click();
    await expect.poll(() => sent.find(r => r.url.includes('community_comments'))?.body).toMatchObject({ post_id: 'p1', body: '¡Vamos!' });
    await expect.poll(() => sent.filter(r => r.url.includes('community-push')).map(r => r.body)).toContainEqual({ kind: 'comment', commentId: 'c2' });
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();

    // A new post with a photo; the profile is published first.
    await page.getByRole('button', { name: /Comparte tu progreso/ }).click();
    await page.getByRole('textbox', { name: /Comparte tu progreso/ }).fill('Semana 1 completada 💪');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog').getByRole('button', { name: 'Galería' }).click();
    await (await chooser).setFiles(fixture('meal.jpg'));
    await page.getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByText('¡Publicado!')).toBeVisible();
    expect(sent.some(r => r.url.includes('community_profiles'))).toBe(true);
    expect(sent.some(r => r.url.includes('/storage/v1/object/community/'))).toBe(true);
    expect(sent.find(r => r.url.includes('community_posts'))?.body).toMatchObject({ body: 'Semana 1 completada 💪' });

    // Report and block someone else's post.
    await page.getByRole('button', { name: 'Opciones' }).first().click();
    await page.getByRole('button', { name: /Bloquear a Ana/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Bloquear a' }).click();
    await expect(page.getByText('¡Nuevo récord en sentadilla! 100 kg')).toHaveCount(0);
});

// Onboarding, then an account made from the community (keeping this phone's plan).
const signUpWithAccount = async (page: Page) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();
    await page.getByRole('link', { name: 'Crear cuenta o iniciar sesión' }).click();
    await page.getByRole('button', { name: '¿No tienes cuenta? Créala gratis' }).click();
    await page.getByLabel('Correo electrónico').fill('sebas@example.com');
    await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    // A plan just made goes to the new account without asking.
    await expect(page.getByRole('link', { name: 'Crear cuenta o iniciar sesión' })).toHaveCount(0);
};

test('community: the official account, pinned and in the app language', async ({ page }) => {
    await mockAccount(page, { row: null, pushed: [] as Record<string, unknown>[] });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const official = { name: 'Equipo Fitness Life', avatar_path: null, updated_at: '2026-12-10T10:00:00Z', is_official: true };
    const at = new Date(Date.now() - 86400_000).toISOString();
    const welcome = [
        { id: 'w-es', lang: 'es', body: '¡Bienvenidos a la comunidad de Fitness Life! 💪' },
        { id: 'w-en', lang: 'en', body: 'Welcome to the Fitness Life community! 💪' },
        { id: 'w-pt', lang: 'pt', body: 'Bem-vindos à comunidade Fitness Life! 💪' },
    ].map(p => ({ ...p, kind: 'general', pinned: true, video_path: null, image_path: null, created_at: at, user_id: 'team', author: official, community_likes: [{ count: 0 }], community_comments: [{ count: 0 }] }));
    const daily = [{ id: 'd-es', lang: 'es', body: 'Pregunta del día: ¿gym, casa o parque?' }, { id: 'd-en', lang: 'en', body: 'Question of the day: gym, home or park?' }]
        .map(p => ({ ...p, kind: 'question', pinned: false, video_path: null, image_path: null, created_at: new Date().toISOString(), user_id: 'team', author: official, community_likes: [{ count: 0 }], community_comments: [{ count: 0 }] }));
    await page.route(/http:\/\/ai\.test\/rest\/v1\/community_/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        if (url.includes('community_posts')) return route.fulfill({ headers: cors, json: url.includes('pinned=eq.true') ? welcome : [...daily, ...welcome] });
        return route.fulfill({ headers: cors, json: [] });
    });
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();
    // The welcome first, once, in Spanish; the English and Portuguese ones are not shown.
    const posts = page.locator('article');
    await expect(posts.first()).toContainText('¡Bienvenidos a la comunidad de Fitness Life!');
    await expect(posts.first()).toContainText('Fijado');
    await expect(posts.first()).toContainText('Oficial');
    await expect(posts.first()).toContainText('Equipo Fitness Life');
    await expect(page.getByText('Pregunta del día: ¿gym, casa o parque?')).toBeVisible();
    await expect(posts).toHaveCount(2);
    await expect(page.getByText('Welcome to the Fitness Life community!')).toHaveCount(0);
    await expect(page.getByText('Question of the day')).toHaveCount(0);
});

test('community: stories, following someone with a private profile, and my own private profile', async ({ page }) => {
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const sent: { url: string; method: string; body: unknown }[] = [];
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
    const ana = { name: 'Ana', avatar_path: null, updated_at: '2026-10-08T10:00:00Z' };
    let anaFollow: string | null = null; // my follow of Ana: null, 'pending' or 'accepted'
    let myPrivate = false;
    const leoRequest = [{ follower: 'leo', created_at: new Date().toISOString(), author: { name: 'Leo', avatar_path: null, updated_at: '2026-10-08T10:00:00Z' } }];
    let requests = leoRequest;
    const anaPost = {
        id: 'p1', body: 'Día de pierna 🦵', image_path: null, created_at: new Date(Date.now() - 3600_000).toISOString(),
        user_id: 'ana', author: ana, community_likes: [{ count: 0 }], community_comments: [{ count: 0 }],
    };
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/(rpc\/)?community_|storage\/v1\/)/, async route => {
        const req = route.request();
        const method = req.method();
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        // The "Following" feed, matched on the server.
        if (url.includes('/rpc/community_following_posts')) return route.fulfill({ headers: cors, json: anaFollow === 'accepted' ? [anaPost] : [] });
        if (method === 'HEAD') {
            const n = url.includes('community_follows') && url.includes('following=eq.ana') ? (anaFollow === 'accepted' ? 13 : 12)
                : url.includes('community_follows') && url.includes('follower=eq.ana') ? 7
                    : url.includes('community_posts') ? 1 : 0;
            return route.fulfill({ status: 200, headers: { ...cors, 'content-range': `0-0/${n}` }, body: '' });
        }
        if (method !== 'GET') {
            const body = req.postData() ? (() => { try { return req.postDataJSON(); } catch { return null; } })() : null;
            sent.push({ url, method, body });
            if (url.includes('community_follows') && method === 'POST') anaFollow = 'pending';
            if (url.includes('community_follows') && method === 'PATCH') requests = [];
            if (url.includes('community_profiles') && method === 'PATCH') {
                myPrivate = (body as { is_private: boolean }).is_private;
                return route.fulfill({ status: 200, headers: cors, json: [{ id: ME }] }); // the updated row
            }
            return route.fulfill({ status: url.includes('/storage/') ? 200 : 201, headers: cors, json: url.includes('/storage/') ? { Key: 'k' } : [] });
        }
        if (url.includes('community_stories')) {
            return route.fulfill({ headers: cors, json: [
                { id: 's1', user_id: 'ana', image_path: 'ana/stories/s1.jpg', caption: 'Rumbo al gym 💪', created_at: new Date(Date.now() - 7200_000).toISOString(), author: ana },
            ] });
        }
        if (url.includes('/rest/v1/community_profiles') && url.includes('id=eq.ana')) return route.fulfill({ headers: cors, json: [{ ...ana, id: 'ana', is_private: true }] });
        if (url.includes('/rest/v1/community_profiles') && url.includes(`id=eq.${ME}`)) return route.fulfill({ headers: cors, json: [{ is_private: myPrivate }] });
        if (url.includes('community_follows')) {
            if (url.includes('following=eq.ana') && url.includes(`follower=eq.${ME}`)) return route.fulfill({ headers: cors, json: anaFollow ? [{ status: anaFollow }] : [] });
            if (url.includes(`following=eq.${ME}`) && url.includes('status=eq.pending')) return route.fulfill({ headers: cors, json: requests });
            return route.fulfill({ headers: cors, json: [] });
        }
        if (url.includes('community_posts')) return route.fulfill({ headers: cors, json: url.includes('user_id=eq.ana') && anaFollow !== 'accepted' ? [] : [anaPost] });
        return route.fulfill({ headers: cors, json: [] });
    });
    await page.route('http://ai.test/storage/v1/object/public/**', route => route.fulfill({ path: fixture('meal.jpg') }));

    await signUpWithAccount(page);
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();

    // A story at the top: opens full screen, with its caption.
    await page.getByRole('button', { name: 'Historia de Ana' }).click();
    const viewer = page.getByRole('dialog', { name: 'Historia de Ana' });
    await expect(viewer.getByText('Rumbo al gym 💪')).toBeVisible();
    await viewer.getByRole('button', { name: 'Cerrar' }).click();
    await expect(viewer).toBeHidden();

    // My own story: a photo and a caption.
    await page.getByRole('button', { name: 'Nueva historia' }).click();
    const composer = page.getByRole('dialog', { name: 'Nueva historia' });
    const chooser = page.waitForEvent('filechooser');
    await composer.getByRole('button', { name: 'Galería' }).click();
    await (await chooser).setFiles(fixture('meal.jpg'));
    await composer.getByLabel('Escribe algo (opcional)').fill('Mi primera historia');
    await composer.getByRole('button', { name: 'Compartir historia' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Acepto' }).click();
    await expect(page.getByText('¡Historia publicada! Dura 24 horas')).toBeVisible();
    expect(sent.find(r => r.url.includes('community_stories'))?.body).toMatchObject({ user_id: ME, caption: 'Mi primera historia' });
    expect(sent.some(r => r.url.includes('/storage/v1/object/community/') && r.url.includes('/stories/'))).toBe(true);

    // Ana's profile is private: ask to follow.
    await page.getByRole('link', { name: /Ana/ }).first().click();
    await expect(page.getByText('Esta cuenta es privada')).toBeVisible();
    await expect(page.getByText('12', { exact: true })).toBeVisible(); // followers
    await page.getByRole('button', { name: 'Seguir' }).click();
    await expect(page.getByText(/Solicitud enviada/)).toBeVisible();
    expect(sent.find(r => r.url.includes('community_follows') && r.method === 'POST')?.body).toMatchObject({ follower: ME, following: 'ana' });
    await expect(page.getByRole('button', { name: 'Solicitado' })).toBeVisible();

    // Once Ana accepts, her posts show.
    anaFollow = 'accepted';
    await page.reload();
    await expect(page.getByText('Día de pierna 🦵')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Siguiendo' })).toBeVisible();

    // The "Following" feed has her post.
    await page.getByRole('link', { name: 'Comunidad', exact: true }).click();
    await page.getByRole('tab', { name: 'Siguiendo' }).click();
    await expect(page.getByText('Día de pierna 🦵')).toBeVisible();
    await page.getByRole('tab', { name: 'Siguiendo' }).click(); // the same tab again keeps the posts
    await expect(page.getByText('Día de pierna 🦵')).toBeVisible();

    // My profile: private, and Leo's request accepted.
    await expect(page.getByText('1 solicitudes para seguirte')).toBeVisible();
    await page.getByRole('link', { name: 'Mi perfil' }).click();
    await page.getByRole('switch', { name: 'Perfil privado' }).click();
    await expect(page.getByText('Tu perfil ahora es privado')).toBeVisible();
    expect(sent.find(r => r.url.includes('community_profiles') && r.method === 'PATCH')?.body).toEqual({ is_private: true });
    await page.getByRole('button', { name: 'Aceptar a Leo' }).click();
    await expect(page.getByText('Leo ahora te sigue')).toBeVisible();
    expect(sent.find(r => r.url.includes('community_follows') && r.method === 'PATCH')).toMatchObject({ body: { status: 'accepted' } });
    expect(sent.find(r => r.url.includes('community_follows') && r.method === 'PATCH')!.url).toContain('follower=eq.leo');
});

// Newer Chrome (Android, 2026) returns a Promise from window.scrollTo. An
// effect that returned it broke every tab change with "is not a function".
test('tabs work when scrollTo returns a Promise, like newer Chrome', async ({ page }) => {
    await page.addInitScript(() => {
        const scrollTo = window.scrollTo.bind(window) as (...args: unknown[]) => void;
        window.scrollTo = ((...args: unknown[]) => {
            scrollTo(...args);
            return Promise.resolve();
        }) as unknown as typeof window.scrollTo;
    });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await onboard(page);
    await startPlan(page);
    for (const tab of ['Rutinas', 'Progreso', 'Nutrición', 'Ajustes', 'Inicio']) {
        await page.getByRole('link', { name: tab, exact: true }).click();
        await expect(page.getByRole('navigation').getByRole('link', { name: tab, exact: true })).toHaveClass(/text-brand/);
    }
    await expect(page.getByText('Algo salió mal en esta pantalla')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('legal page has terms and privacy in three languages', async ({ page }) => {
    await page.goto('/legal.html#privacy');
    await expect(page.getByRole('heading', { name: 'Términos de uso' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Política de privacidade' })).toBeVisible();
});

test('workout extras: repeat the last set, machine taken, then recovery, activity, BMI and share cards', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();

    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await squat.getByLabel('Peso serie 1').fill('80');
    await squat.getByLabel('Repeticiones serie 1').fill('8');
    await squat.getByLabel('Marcar serie 1 como hecha').click();
    // One tap logs the same set again and starts the rest.
    await squat.getByRole('button', { name: 'Repetir la serie anterior' }).click();
    await expect(squat.getByLabel('Marcar serie 2 como hecha')).toHaveAttribute('aria-pressed', 'true');
    await expect(squat.getByLabel('Peso serie 2')).toHaveValue('80');
    await expect(squat.getByLabel('Repeticiones serie 2')).toHaveValue('8');
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('button', { name: 'Saltar' }).click();

    // The bench is taken: same muscle with dumbbells instead.
    const bench = page.getByRole('region', { name: 'Press de banca', exact: true });
    await bench.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByRole('dialog', { name: 'Press de banca' }).getByRole('button', { name: 'Máquina ocupada' }).click();
    const sheet = page.getByRole('dialog', { name: 'Máquina ocupada' });
    await expect(sheet.getByText('Press de banca con mancuernas')).toBeVisible();
    await sheet.getByRole('button', { name: /Press de banca con mancuernas/ }).click();
    await expect(page.getByText('Cambiado por Press de banca con mancuernas')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Press de banca con mancuernas' })).toBeVisible();

    await page.getByRole('button', { name: 'Terminar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
    await page.getByRole('link', { name: 'Listo' }).click();

    // Legs were trained hard: they are recovering (shown in Progress).
    await page.getByRole('link', { name: 'Progreso', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Recuperación muscular' })).toBeVisible();
    await expect(page.getByText(/piernas/i).first()).toBeVisible();

    await page.getByRole('link', { name: /Tus días activos/ }).click();
    await expect(page.getByRole('heading', { name: 'Tus días activos' })).toBeVisible();
    await expect(page.getByText(/Este mes: entrenaste 1 día/)).toBeVisible();

    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    await expect(page.getByText('24,7')).toBeVisible();
    await expect(page.getByText('Peso saludable', { exact: true })).toBeVisible();

    await page.goto('/#/wrapped');
    await expect(page.getByRole('img', { name: 'Vista previa de la tarjeta' })).toBeVisible();
    await page.getByRole('radio', { name: 'Récords' }).click();
    await expect(page.getByRole('img', { name: 'Vista previa de la tarjeta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compartir en Instagram' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Compartir en Facebook' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Compartir en TikTok' })).toBeEnabled();
});

test('women\'s section builds her own plan to lose or keep weight', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Rutinas', exact: true }).click();
    await page.getByRole('link', { name: /Entrenamiento para mujeres/ }).click();
    await page.getByRole('radio', { name: 'Mantener y tonificar' }).click();
    await page.getByRole('radio', { name: 'Casa' }).click();
    await expect(page.getByText('Mujer: tonifica en casa')).toBeVisible();
    await page.getByRole('button', { name: 'Empezar este plan' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Empezar' }).click();
    await expect(page.getByRole('heading', { name: 'Glúteos', exact: true })).toBeVisible();
});

test('before and after: two photos together with the watermark', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.goto('/#/antes-despues');
    for (const which of ['Antes', 'Después']) {
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: which, exact: true }).click();
        await (await chooser).setFiles(fixture('face.jpg'));
    }
    await expect(page.getByRole('img', { name: 'Vista previa del antes y después' })).toBeVisible();
    await page.getByRole('radio', { name: 'Superpuestas' }).click();
    await expect(page.getByRole('slider', { name: 'Mover la división' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compartir en Facebook' })).toBeVisible();
});

test('offline: says nothing is lost, and the rest sound can be turned off', async ({ page, context }) => {
    await onboard(page);
    await startPlan(page);
    await context.setOffline(true);
    await expect(page.getByText(/Sin conexión: todo se guarda en el teléfono/)).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(/Sin conexión: todo se guarda en el teléfono/)).toHaveCount(0);

    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    const sound = page.getByRole('switch', { name: 'Sonido del cronómetro y del descanso' });
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch', { name: 'Alertas de recuperación' })).toHaveAttribute('aria-checked', 'true');
});

test('completing the week refreshes the plan\'s routines', async ({ page }) => {
    await onboard(page, { days: '2' });
    await startPlan(page);
    for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Empezar entreno' }).click();
        await page.getByLabel('Marcar serie 1 como hecha').first().click();
        await page.getByRole('button', { name: 'Terminar' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
        await page.getByRole('link', { name: 'Listo' }).click();
    }
    await expect(page.getByText('¡Semana completada!')).toBeVisible();
    await expect(page.getByText(/semana 2 \(más volumen\)/)).toBeVisible();
    await page.getByRole('link', { name: 'Ver mis rutinas' }).click();
    await expect(page.getByText(/Semana 2 de tu plan · más volumen/)).toBeVisible();
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.getByText('¡Semana completada!')).toHaveCount(0);
});

test('Gym Wrapped: gym background by default, or the user\'s own photo', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.goto('/#/wrapped');
    await expect(page.getByRole('radio', { name: 'Gym' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('img', { name: 'Vista previa de la tarjeta' })).toBeVisible();
    const before = await page.getByRole('img', { name: 'Vista previa de la tarjeta' }).getAttribute('src');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('radio', { name: 'Tu foto' }).click();
    await (await chooser).setFiles(fixture('face.jpg'));
    await expect(page.getByRole('button', { name: 'Tomar foto' })).toBeVisible();
    await expect.poll(() => page.getByRole('img', { name: 'Vista previa de la tarjeta' }).getAttribute('src')).not.toBe(before);
});

test('the app icon color can be changed in Settings', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    const icons = page.getByRole('radiogroup', { name: 'Ícono de la app' });
    await expect(icons.getByRole('radio')).toHaveCount(9);
    await expect(icons.getByRole('radio', { name: 'Fondo blanco' })).toHaveAttribute('aria-checked', 'true');
    await icons.getByRole('radio', { name: 'Morado' }).click();
    await expect(icons.getByRole('radio', { name: 'Morado' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Ícono Morado listo')).toBeVisible();
    // On the web the tab icon changes, and the choice is kept.
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image\/svg\+xml,.*%237c3aed/);
    await page.reload();
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /%237c3aed/);
    await expect(icons.getByRole('radio', { name: 'Morado' })).toHaveAttribute('aria-checked', 'true');
});

test('workout: switch to pounds, adjust with the − / + buttons, and the next set starts from the weight lifted', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await expect(page.getByText('Ejercicio 1 de 6')).toBeVisible();

    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await squat.getByLabel('Peso serie 1').fill('80');
    await squat.getByRole('button', { name: 'Subir el peso de la serie 1' }).click();
    await expect(squat.getByLabel('Peso serie 1')).toHaveValue('82,5');
    await squat.getByRole('button', { name: 'Una repetición más serie 1' }).click();
    await squat.getByLabel('Marcar serie 1 como hecha').click();
    // The next set starts from the weight just lifted; the rest shows what comes next.
    await expect(squat.getByLabel('Peso serie 2')).toHaveValue('82,5');
    await expect(page.getByRole('timer')).toContainText('Sentadilla con barra · serie 2');
    await page.getByRole('button', { name: 'Saltar' }).click();

    // Pounds right from the workout: the same weights, now in lbs, and the whole app follows.
    await page.getByRole('button', { name: 'Más opciones' }).first().click();
    const options = page.getByRole('dialog', { name: 'Más opciones' });
    await options.getByRole('radio', { name: 'lb', exact: true }).click();
    await options.getByRole('button', { name: 'Cerrar' }).click();
    await expect(squat.getByLabel('Peso serie 1')).toHaveValue('182');
    await expect(squat.getByRole('button', { name: 'Subir el peso de la serie 2' })).toHaveText('+5');
    await page.getByRole('button', { name: 'Ir a Press de banca' }).click();
    await page.getByRole('button', { name: /Volver/ }).click();
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'lb', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('online trainers: languages, price in the app, and the owner sets the price and commission', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const ana = {
        id: 't1', user_id: 'ana', name: 'Ana Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.', experience_years: 10,
        certifications: 'NSCA', languages: 'es,en', country: 'España', price: '30 $/mes', contact: '+34600111222', status: 'pending',
        app_price: '', payment_url: '', price_cents: 0, currency: 'usd', fee_percent: 25, payouts_ready: false, profile: null,
    };
    const updates: Record<string, unknown>[] = [];
    await page.route(/http:\/\/ai\.test\/rest\/v1\/(rpc\/(trainers_listed|trainer_links|trainer_client_counts)|app_admins|trainer_applications)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('trainers_listed')) {
            return route.fulfill({ headers: cors, json: [
                { ...ana, status: undefined, price_cents: 4900, hire_in_app: true, contact: '', avatar_path: null, profile_updated_at: null },
                { ...ana, id: 't2', user_id: 'leo', name: 'Leo Fit', languages: 'pt', hire_in_app: false, avatar_path: null, profile_updated_at: null },
            ] });
        }
        if (url.includes('trainer_links') || url.includes('trainer_client_counts')) return route.fulfill({ headers: cors, json: [] });
        if (url.includes('app_admins')) return route.fulfill({ headers: cors, json: { user_id: '00000000-0000-0000-0000-0000000000aa' } });
        if (req.method() === 'PATCH') {
            updates.push(req.postDataJSON());
            return route.fulfill({ status: 204, headers: cors });
        }
        // My own application (none) or every application for the owner.
        return route.fulfill({ headers: cors, json: url.includes('user_id=eq.') ? [] : [ana] });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores');

    // Each trainer shows the languages they speak and the monthly price; filter by language.
    const anaCard = page.getByRole('article', { name: 'Ana Coach' });
    await expect(anaCard.getByText('Español')).toBeVisible();
    await expect(anaCard.getByText('English')).toBeVisible();
    await expect(anaCard.getByText(/49.*\/mes/)).toBeVisible();
    // Hired in the app; the contact stays private.
    await expect(anaCard.getByRole('button', { name: 'Contratar' })).toBeVisible();
    await expect(anaCard.getByText(/Pago mensual seguro con Stripe/)).toBeVisible();
    await expect(page.getByRole('article', { name: 'Leo Fit' }).getByRole('link', { name: 'Contactar' })).toBeVisible();
    await page.getByRole('radio', { name: /Português/ }).click();
    await expect(page.getByRole('article', { name: 'Ana Coach' })).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'Leo Fit' })).toBeVisible();

    // The owner approves an application and sets the monthly price and commission.
    await page.getByRole('button', { name: /Gestionar entrenadores/ }).click();
    const app = page.getByRole('article', { name: 'Ana Coach' });
    await expect(app.getByText('30 $/mes')).toBeVisible(); // what the trainer asks for
    await expect(app.getByText(/Aún no conectó sus cobros/)).toBeVisible();
    await app.getByLabel('Precio al mes').fill('49');
    await app.getByLabel('Comisión %').fill('20');
    await expect(app.getByText(/El entrenador recibe 39,20/)).toBeVisible();
    await app.getByLabel('Enlace de pago manual (opcional)').fill('http://not-secure');
    await app.getByRole('button', { name: 'Aprobar y publicar' }).click();
    await expect(page.getByText('El enlace de pago debe empezar por https://')).toBeVisible();
    await app.getByLabel('Enlace de pago manual (opcional)').fill('');
    await app.getByRole('button', { name: 'Aprobar y publicar' }).click();
    await expect(page.getByText('Entrenador publicado')).toBeVisible();
    expect(updates).toEqual([expect.objectContaining({ status: 'approved', price_cents: 4900, currency: 'usd', fee_percent: 20, payment_url: '' })]);
    expect(updates[0].app_price).toMatch(/49.*\/mes/);
});

test('hire a trainer in the app: pay with Stripe, chat, and cancel', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let hired = false;
    let canceled = false;
    const messages: Record<string, unknown>[] = [];
    const calls: Record<string, unknown>[] = [];
    const pushes: Record<string, unknown>[] = [];
    const link = () => ({
        id: 'h1', role: 'client', status: 'active', trainer_id: 't1', trainer_name: 'Ana Coach', trainer_avatar: null, trainer_avatar_updated: null,
        client_name: 'Sebas', client_avatar: null, client_avatar_updated: null, amount_cents: 4900, currency: 'usd', fee_percent: 25,
        current_period_end: '2026-11-19T10:00:00Z', cancel_at_period_end: canceled, open: true, unread: 0, last_message_at: null, created_at: '2026-10-19T10:00:00Z',
    });
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/(rpc\/(trainers_listed|trainer_links|trainer_mark_read)|app_admins|trainer_applications|trainer_messages)|functions\/v1\/(trainer-pay|chat-push))/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        // The other person's phone gets a notification.
        if (url.includes('chat-push')) {
            pushes.push(req.postDataJSON() as Record<string, unknown>);
            return route.fulfill({ headers: cors, json: { sent: 1 } });
        }
        if (url.includes('trainers_listed')) {
            return route.fulfill({ headers: cors, json: [{
                id: 't1', user_id: 'ana', name: 'Ana Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.', experience_years: 10,
                certifications: '', languages: 'es', country: 'España', app_price: '', payment_url: '', contact: '', avatar_path: null, profile_updated_at: null,
                price_cents: 4900, currency: 'usd', hire_in_app: true,
            }] });
        }
        if (url.includes('trainer_links')) return route.fulfill({ headers: cors, json: hired ? [link()] : [] });
        if (url.includes('trainer_mark_read')) return route.fulfill({ status: 204, headers: cors });
        if (url.includes('app_admins')) return route.fulfill({ headers: cors, json: null });
        if (url.includes('trainer_applications')) return route.fulfill({ headers: cors, json: [] });
        if (url.includes('trainer_messages')) {
            if (req.method() === 'POST') {
                const body = req.postDataJSON() as { link_id: string; body: string };
                const row = { id: messages.length + 1, sender_id: ME, body: body.body, created_at: new Date().toISOString() };
                messages.push({ ...row, link_id: body.link_id });
                return route.fulfill({ status: 201, headers: cors, json: row });
            }
            return route.fulfill({ headers: cors, json: [...messages].reverse() });
        }
        // The trainer-pay function.
        const body = req.postDataJSON() as Record<string, unknown>;
        calls.push(body);
        if (body.action === 'checkout') return route.fulfill({ headers: cors, json: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } });
        if (body.action === 'sync') {
            hired = true;
            return route.fulfill({ headers: cors, json: { hired: 'h1' } });
        }
        if (body.action === 'cancel') {
            canceled = true;
            return route.fulfill({ headers: cors, json: { ok: true } });
        }
        return route.fulfill({ status: 400, headers: cors, json: { error: 'unknown action' } });
    });
    // Stripe Checkout: the payment goes through and Stripe sends the person back.
    await page.route('https://checkout.stripe.com/**', route => route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("http://localhost:4321/stripe-return.html?to=hired&app=web")</script>',
    }));
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores');

    await page.getByRole('article', { name: 'Ana Coach' }).getByRole('button', { name: 'Contratar' }).click();
    // Back from Stripe: the hire is saved and its chat opens.
    await expect(page.getByRole('heading', { name: 'Ana Coach' })).toBeVisible();
    expect(calls[0]).toEqual(expect.objectContaining({ action: 'checkout', trainerId: 't1', platform: 'web', lang: 'es' }));
    expect(calls.map(c => c.action)).toContain('sync');
    await expect(page.getByText(/Aún no hay mensajes/)).toBeVisible();
    await expect(page.getByText(/Se renueva el/)).toBeVisible();

    await page.getByLabel('Escribe un mensaje…').fill('¡Hola Ana! Quiero ganar fuerza.');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.getByText('¡Hola Ana! Quiero ganar fuerza.')).toBeVisible();
    expect(messages[0]).toEqual(expect.objectContaining({ link_id: 'h1', body: '¡Hola Ana! Quiero ganar fuerza.' }));
    await expect.poll(() => pushes).toEqual([{ messageId: 1 }]);

    // The conversation can be reported to the team (App Review 1.2).
    const reports: Record<string, unknown>[] = [];
    await page.route(/http:\/\/ai\.test\/rest\/v1\/app_feedback/, async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        reports.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill({ status: 201, headers: cors, body: '' });
    });
    await page.getByRole('button', { name: 'Opciones' }).click();
    await page.getByRole('button', { name: 'Reportar conversación' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reportar' }).click();
    await expect(page.getByText('Gracias, lo revisaremos')).toBeVisible();
    expect(reports[0]).toEqual(expect.objectContaining({ kind: 'problem', message: expect.stringContaining('Chat report · hire h1') }));

    // Cancel: the trainer stays until the end of the paid month.
    await page.getByRole('button', { name: 'Opciones' }).click();
    await page.getByRole('button', { name: 'Cancelar suscripción' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar suscripción' }).click();
    await expect(page.getByText('Suscripción cancelada. No se te volverá a cobrar.')).toBeVisible();
    await expect(page.getByText(/Termina el/)).toBeVisible();
    expect(calls.at(-1)).toEqual(expect.objectContaining({ action: 'cancel', linkId: 'h1' }));

    // The trainers page lists the hire under "My trainers".
    await page.goto('/#/entrenadores');
    await expect(page.getByRole('button', { name: /Ana Coach.*Activo/ })).toBeVisible();
    await expect(page.getByRole('article', { name: 'Ana Coach' }).getByRole('button', { name: 'Abrir chat' })).toBeVisible();
});

test('trainer dashboard: connect payouts with Stripe and see clients', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let connected = false;
    const calls: Record<string, unknown>[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/(rpc\/trainer_links|trainer_applications)|functions\/v1\/trainer-pay)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('trainer_applications')) {
            return route.fulfill({ headers: cors, json: {
                id: 't1', user_id: '00000000-0000-0000-0000-0000000000aa', name: 'Sebas Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.',
                experience_years: 10, certifications: '', languages: 'es', price: '', contact: '+34600111222', country: 'México', status: 'approved',
                app_price: '', payment_url: '', price_cents: 4900, currency: 'usd', fee_percent: 25, payouts_ready: connected, profile: null,
            } });
        }
        if (url.includes('trainer_links')) {
            return route.fulfill({ headers: cors, json: [{
                id: 'h9', role: 'trainer', status: 'active', trainer_id: 't1', trainer_name: 'Sebas Coach', trainer_avatar: null, trainer_avatar_updated: null,
                client_name: 'Carla', client_avatar: null, client_avatar_updated: null, amount_cents: 4900, currency: 'usd', fee_percent: 25,
                current_period_end: '2026-11-19T10:00:00Z', cancel_at_period_end: false, open: true, unread: 2, last_message_at: null, created_at: '2026-10-01T10:00:00Z',
            }] });
        }
        const body = req.postDataJSON() as Record<string, unknown>;
        calls.push(body);
        if (body.action === 'status') return route.fulfill({ headers: cors, json: { connected, ready: connected, detailsSubmitted: connected } });
        if (body.action === 'connect') {
            connected = true;
            return route.fulfill({ headers: cors, json: { url: 'https://connect.stripe.com/setup/e/acct_1/test' } });
        }
        return route.fulfill({ status: 400, headers: cors, json: { error: 'unknown action' } });
    });
    // Stripe's set-up pages, then back to the app.
    await page.route('https://connect.stripe.com/**', route => route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("http://localhost:4321/stripe-return.html?to=connected&app=web")</script>',
    }));
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores/panel');

    await expect(page.getByText(/49.*\/mes/)).toBeVisible();
    await expect(page.getByText(/Recibes 36,75.*\(75 %\)/)).toBeVisible();
    await expect(page.getByText('Carla')).toBeVisible();
    await expect(page.getByLabel('2 sin leer')).toBeVisible();

    await page.getByLabel('País de tu cuenta bancaria').selectOption('MX');
    await page.getByRole('button', { name: 'Conectar mis cobros' }).click();
    await expect(page.getByText(/Cobros activos/)).toBeVisible();
    expect(calls).toContainEqual(expect.objectContaining({ action: 'connect', country: 'MX', platform: 'web' }));
    await expect(page.getByRole('button', { name: /Ver mis ganancias/ })).toBeVisible();
});

test('trainer videos: an approved trainer uploads a demo to an exercise and it shows there with their name', async ({ page }) => {
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let saved: { exercise_id: string; video_path: string } | null = null;
    const uploads: string[] = [];
    const removed: string[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/(rpc\/(is_approved_trainer|exercise_videos_for)|exercise_videos|trainer_applications)|storage\/v1\/object\/(public\/)?exercise-videos)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = req.url();
        if (url.includes('is_approved_trainer')) return route.fulfill({ headers: cors, json: true });
        if (url.includes('exercise_videos_for')) {
            return route.fulfill({ headers: cors, json: saved ? [{ id: 'v1', trainer_id: ME, video_path: saved.video_path, name: 'Sebas Coach', specialty: 'Fuerza', avatar_path: null, avatar_updated: null, updated_at: '2026-12-10T10:00:00Z' }] : [] });
        }
        if (url.includes('/object/public/')) return route.fulfill({ headers: cors, contentType: 'video/mp4', body: Buffer.alloc(0) });
        if (url.includes('storage/v1/object/exercise-videos')) {
            if (req.method() === 'DELETE') { removed.push(...((req.postDataJSON() as { prefixes?: string[] })?.prefixes ?? [])); return route.fulfill({ headers: cors, json: [] }); }
            uploads.push(url.split('/exercise-videos/')[1]);
            return route.fulfill({ headers: cors, json: { Key: 'ok' } });
        }
        if (url.includes('trainer_applications')) {
            return route.fulfill({ headers: cors, json: {
                id: 't1', user_id: ME, name: 'Sebas Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.', experience_years: 10, certifications: '',
                languages: 'es', price: '', contact: '+34600111222', country: 'México', status: 'approved', app_price: '', payment_url: '', price_cents: 0, currency: 'usd', fee_percent: 25, payouts_ready: false, profile: null,
            } });
        }
        // exercise_videos: read mine, save (upsert) and delete.
        if (req.method() === 'GET') {
            const mine = saved ? [{ exercise_id: saved.exercise_id, video_path: saved.video_path, hidden: false, updated_at: '2026-12-10T10:00:00Z' }] : [];
            return route.fulfill({ headers: cors, json: mine });
        }
        if (req.method() === 'POST') { saved = req.postDataJSON() as typeof saved; return route.fulfill({ status: 201, headers: cors, body: '' }); }
        if (req.method() === 'DELETE') { saved = null; return route.fulfill({ status: 204, headers: cors }); }
        return route.fulfill({ status: 204, headers: cors });
    });
    // A phone that can't read the clip's length (a codec it doesn't play):
    // the upload still goes ahead (the size limit still applies).
    await page.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'src', { set(this: HTMLMediaElement, _v: string) { void _v; setTimeout(() => this.dispatchEvent(new Event('error')), 10); }, get() { return ''; } }); });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();

    // The trainer panel points to it.
    await page.goto('/#/entrenadores/panel');
    await expect(page.getByRole('heading', { name: 'Tus videos de ejercicios' })).toBeVisible();
    await page.getByRole('link', { name: 'Elegir un ejercicio' }).click();
    await page.getByLabel('Buscar ejercicio').fill('dominada');
    await page.getByRole('link', { name: /Dominadas/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Dominadas' })).toBeVisible();

    // Upload: a real (short) clip.
    await page.getByLabel('Subir tu video demo').setInputFiles(path.join(import.meta.dirname, '..', 'src', 'assets', 'motion', 'abductores-maquina.mp4'));
    await expect(page.getByText('¡Listo! Tu video ya se ve en este ejercicio.')).toBeVisible();
    expect(uploads[0]).toMatch(new RegExp(`^${ME}/dominadas-\\d+\\.mp4$`));
    expect(saved).toEqual({ exercise_id: 'dominadas', trainer_id: ME, video_path: uploads[0] });
    await expect(page.getByLabel('Video de Sebas Coach')).toBeVisible();
    await expect(page.getByText('Video del entrenador')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar tu video' })).toBeVisible();

    // Remove it.
    await page.getByRole('button', { name: 'Quitar tu video' }).click();
    await page.getByRole('button', { name: 'Borrar' }).click();
    await expect(page.getByLabel('Video de Sebas Coach')).toHaveCount(0);
    expect(removed).toContain(uploads[0]);
    await expect(page.getByRole('button', { name: 'Subir tu video demo' })).toBeVisible();
});

// A tiny PNG for photo uploads.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('client and trainer tools: reviews, a routine from the trainer, photos in the chat', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const sent: { url: string; method: string; body: unknown }[] = [];
    const messages: Record<string, unknown>[] = [];
    let routineSent = false;
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/|storage\/v1\/|functions\/v1\/chat-push)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        if (!/trainer|storage|chat-push/.test(url)) return route.fallback();
        if (req.method() !== 'GET') sent.push({ url, method: req.method(), body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
        if (url.includes('trainers_listed')) {
            return route.fulfill({ headers: cors, json: [{
                id: 't1', user_id: 'ana', name: 'Ana Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.', experience_years: 10,
                certifications: '', languages: 'es', country: 'España', app_price: '', payment_url: '', contact: '', avatar_path: null, profile_updated_at: null,
                price_cents: 4900, currency: 'usd', hire_in_app: true,
            }] });
        }
        if (url.includes('trainer_ratings')) return route.fulfill({ headers: cors, json: [{ trainer_id: 't1', stars: 4.5, reviews: 2 }] });
        if (url.includes('trainer_reviews_of')) {
            return route.fulfill({ headers: cors, json: [{ client_id: 'leo', stars: 5, body: 'Me cambió la forma de entrenar.', updated_at: '2026-10-10T10:00:00Z', name: 'Leo', avatar_path: null, avatar_updated: null }] });
        }
        if (url.includes('trainer_reviews')) return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers: cors, json: req.method() === 'GET' ? null : [] });
        if (url.includes('trainer_links')) {
            return route.fulfill({ headers: cors, json: [{
                id: 'h1', role: 'client', status: 'active', trainer_id: 't1', trainer_name: 'Ana Coach', trainer_avatar: null, trainer_avatar_updated: null,
                client_name: 'Sebas', client_avatar: null, client_avatar_updated: null, amount_cents: 4900, currency: 'usd', fee_percent: 25,
                current_period_end: '2026-11-19T10:00:00Z', cancel_at_period_end: false, open: true, unread: 0, last_message_at: null, created_at: '2026-10-19T10:00:00Z',
            }] });
        }
        if (url.includes('trainer_mark_read')) return route.fulfill({ status: 204, headers: cors });
        if (url.includes('trainer_routines')) {
            if (req.method() === 'PATCH') {
                routineSent = true;
                return route.fulfill({ status: 204, headers: cors });
            }
            return route.fulfill({ headers: cors, json: routineSent ? [] : [{ id: 'r1', routine: { name: 'Pierna de Ana', exercises: [{ exerciseId: 'sentadilla', sets: 4, repMin: 6, repMax: 8, restSec: 120 }] } }] });
        }
        if (url.includes('trainer_messages')) {
            if (req.method() === 'POST') {
                const body = req.postDataJSON() as { body: string; image_path?: string };
                const row = { id: messages.length + 1, sender_id: ME, body: body.body, image_path: body.image_path ?? null, created_at: new Date().toISOString() };
                messages.push(row);
                return route.fulfill({ status: 201, headers: cors, json: row });
            }
            return route.fulfill({ headers: cors, json: [...messages].reverse() });
        }
        if (url.includes('trainer_applications')) return route.fulfill({ headers: cors, json: [] });
        if (url.includes('/storage/v1/object/sign/')) return route.fulfill({ headers: cors, json: { signedURL: '/object/sign/trainer-chat/photo.png?token=t' } });
        if (url.includes('/storage/v1/object/sign') || url.includes('photo.png')) return route.fulfill({ headers: cors, contentType: 'image/png', body: PNG });
        if (url.includes('/storage/v1/object/trainer-chat/')) return route.fulfill({ headers: cors, json: { Key: 'k' } });
        if (url.includes('chat-push')) return route.fulfill({ headers: cors, json: { sent: 1 } });
        return route.fulfill({ headers: cors, json: [] });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores');

    // The routine the trainer sent goes straight into Routines.
    await expect(page.getByText('Tu entrenador te envió la rutina «Pierna de Ana». Ya está en Rutinas.')).toBeVisible();
    await expect.poll(() => sent.some(r => r.url.includes('trainer_routines') && r.method === 'PATCH')).toBe(true);

    // Reviews, and rating the hired trainer.
    const card = page.getByRole('article', { name: 'Ana Coach' });
    await card.getByRole('button', { name: /4,5 · 2 reseñas/ }).click();
    const reviews = page.getByRole('dialog', { name: 'Reseñas de Ana Coach' });
    await expect(reviews.getByText('Me cambió la forma de entrenar.')).toBeVisible();
    await reviews.getByRole('button', { name: 'Calificar a Ana Coach' }).click();
    const rate = page.getByRole('dialog', { name: 'Calificar a Ana Coach' });
    await rate.getByRole('radio', { name: '5 de 5 estrellas' }).click();
    await rate.getByLabel(/Cuenta cómo te va/).fill('Muy atenta y clara.');
    await rate.getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(page.getByText('¡Gracias por tu reseña!')).toBeVisible();
    expect(sent.find(r => r.url.includes('/rest/v1/trainer_reviews') && r.method === 'POST')?.body).toEqual({ trainer_id: 't1', client_id: ME, stars: 5, body: 'Muy atenta y clara.' });

    // A photo in the chat.
    await card.getByRole('button', { name: 'Abrir chat' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Enviar una foto' }).click();
    await (await chooser).setFiles({ name: 'comida.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByRole('img', { name: 'Foto enviada en el chat' })).toBeVisible();
    expect(messages[0]).toMatchObject({ body: '', image_path: expect.stringMatching(/^h1\/.+\.jpg$/) });
    expect(sent.some(r => r.url.includes('/storage/v1/object/trainer-chat/h1/') && r.method === 'POST')).toBe(true);

    // Sharing workouts with the trainer is on, and can be turned off.
    await page.getByRole('button', { name: 'Opciones' }).click();
    const share = page.getByRole('menuitemcheckbox', { name: /Compartir mis entrenamientos con mi entrenador/ });
    await expect(share).toHaveAttribute('aria-checked', 'true');
    await share.click();
    await expect(share).toHaveAttribute('aria-checked', 'false');

    // The routine is there to train.
    await page.goto('/#/rutinas');
    await expect(page.getByRole('link', { name: /Pierna de Ana/ })).toHaveCount(1);
});

test("trainer tools: the client's workouts and sending a routine", async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const sent: { url: string; method: string; body: unknown }[] = [];
    const messages: Record<string, unknown>[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/|functions\/v1\/(trainer-pay|chat-push))/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        if (!/trainer|chat-push/.test(url)) return route.fallback();
        if (req.method() !== 'GET') sent.push({ url, method: req.method(), body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
        if (url.includes('trainer_applications')) {
            return route.fulfill({ headers: cors, json: {
                id: 't1', user_id: ME, name: 'Sebas Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.',
                experience_years: 10, certifications: '', languages: 'es', price: '', contact: '+34600111222', country: 'México', status: 'approved',
                app_price: '', payment_url: '', price_cents: 4900, currency: 'usd', fee_percent: 25, payouts_ready: true, profile: null,
            } });
        }
        if (url.includes('trainer_links')) {
            return route.fulfill({ headers: cors, json: [{
                id: 'h9', role: 'trainer', status: 'active', trainer_id: 't1', trainer_name: 'Sebas Coach', trainer_avatar: null, trainer_avatar_updated: null,
                client_name: 'Carla', client_avatar: null, client_avatar_updated: null, amount_cents: 4900, currency: 'usd', fee_percent: 25,
                current_period_end: '2026-11-19T10:00:00Z', cancel_at_period_end: false, open: true, unread: 0, last_message_at: null, created_at: '2026-10-01T10:00:00Z',
            }] });
        }
        if (url.includes('trainer_last_sessions')) return route.fulfill({ headers: cors, json: [{ link_id: 'h9', started_at: '2026-10-19T18:00:00Z' }] });
        if (url.includes('trainer_client_sessions')) {
            return route.fulfill({ headers: cors, json: [{
                id: 'w1', started_at: '2026-10-19T18:00:00Z',
                summary: { name: 'Pierna', durationMin: 52, sets: 12, volumeKg: 4200, exercises: [{ id: 'sentadilla', name: 'Sentadilla con barra', sets: [{ kg: 80, reps: 8 }, { kg: 85, reps: 6 }] }] },
            }] });
        }
        if (url.includes('trainer_mark_read')) return route.fulfill({ status: 204, headers: cors });
        if (url.includes('trainer_routines')) return route.fulfill({ status: 201, headers: cors, json: [] });
        if (url.includes('trainer_messages')) {
            if (req.method() === 'POST') {
                const body = req.postDataJSON() as { body: string };
                const row = { id: messages.length + 1, sender_id: ME, body: body.body, image_path: null, created_at: new Date().toISOString() };
                messages.push(row);
                return route.fulfill({ status: 201, headers: cors, json: row });
            }
            return route.fulfill({ headers: cors, json: [...messages].reverse() });
        }
        if (url.includes('trainer-pay')) return route.fulfill({ headers: cors, json: { connected: true, ready: true, detailsSubmitted: true } });
        return route.fulfill({ headers: cors, json: { sent: 1 } });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores/panel');

    await expect(page.getByText(/Último entreno: .*19 oct/)).toBeVisible();
    await page.getByRole('button', { name: /Carla/ }).click();

    // Her workouts.
    await page.getByRole('button', { name: 'Ver sus entrenamientos' }).click();
    const workouts = page.getByRole('dialog', { name: 'Entrenamientos de Carla' });
    await expect(workouts.getByText(/52 min · 12 series · 4\.?200 kg/)).toBeVisible();
    await workouts.getByRole('button', { name: /Pierna/ }).click();
    await expect(workouts.getByText('80 kg × 8 · 85 kg × 6')).toBeVisible();
    await workouts.getByRole('button', { name: 'Cerrar' }).click();

    // Send one of my routines: it reaches her Routines and the chat says so.
    await page.getByRole('button', { name: 'Opciones' }).click();
    await page.getByRole('button', { name: 'Enviar una rutina' }).click();
    const pick = page.getByRole('dialog', { name: 'Enviar una rutina' });
    const first = pick.getByRole('button').filter({ hasText: /ejercicios/ }).first();
    const name = (await first.locator('span.truncate').textContent()) ?? '';
    await first.click();
    await expect(page.getByText('Rutina enviada')).toBeVisible();
    const routine = sent.find(r => r.url.includes('trainer_routines'))?.body as { link_id: string; routine: { name: string; exercises: unknown[] } };
    expect(routine.link_id).toBe('h9');
    expect(routine.routine.name).toBe(name);
    expect(routine.routine.exercises.length).toBeGreaterThan(0);
    await expect(page.getByText(`📋 Te envié la rutina «${name}». Ya la tienes en Rutinas.`)).toBeVisible();
});

test('trainer programs: a trainer sells one, a client buys it and gets its routines', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const sent: { url: string; method: string; body: unknown }[] = [];
    let bought = false;
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/|functions\/v1\/trainer-pay)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        if (!/trainer|program/.test(url)) return route.fallback();
        if (req.method() !== 'GET') sent.push({ url, method: req.method(), body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
        if (url.includes('trainers_listed')) {
            return route.fulfill({ headers: cors, json: [{
                id: 't1', user_id: 'ana', name: 'Ana Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.', experience_years: 10,
                certifications: '', languages: 'es', country: 'España', app_price: '', payment_url: '', contact: '', avatar_path: null, profile_updated_at: null,
                price_cents: 4900, currency: 'usd', hire_in_app: true,
            }] });
        }
        if (url.includes('programs_listed')) {
            return route.fulfill({ headers: cors, json: [{
                id: 'p1', trainer_id: 't1', trainer_name: 'Ana Coach', title: 'Fuerza en 8 semanas', description: 'Para ganar fuerza con 3 días por semana.',
                weeks: 8, price_cents: 2900, currency: 'usd', routine_count: 2, owned: bought, sales: bought ? 1 : 0,
            }] });
        }
        if (url.includes('program_content')) {
            return route.fulfill({ headers: cors, json: [{ title: 'Fuerza en 8 semanas', routines: [
                { name: 'Día A', exercises: [{ exerciseId: 'sentadilla', sets: 5, repMin: 5, repMax: 5, restSec: 180 }] },
                { name: 'Día B', exercises: [{ exerciseId: 'press-banca', sets: 5, repMin: 5, repMax: 5, restSec: 180 }] },
            ] }] });
        }
        if (url.includes('trainer-pay')) {
            const body = req.postDataJSON() as { action: string };
            if (body.action === 'buyProgram') return route.fulfill({ headers: cors, json: { url: 'https://checkout.stripe.com/c/pay/cs_test_p1' } });
            if (body.action === 'sync') {
                bought = true;
                return route.fulfill({ headers: cors, json: { hired: null } });
            }
            return route.fulfill({ headers: cors, json: {} });
        }
        return route.fulfill({ headers: cors, json: [] });
    });
    await page.route('https://checkout.stripe.com/**', route => route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("http://localhost:4321/stripe-return.html?to=bought&app=web")</script>',
    }));
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores');

    await page.getByRole('article', { name: 'Ana Coach' }).getByRole('button', { name: '1 programa' }).click();
    const sheet = page.getByRole('dialog', { name: 'Programas de Ana Coach' });
    await expect(sheet.getByText('Para ganar fuerza con 3 días por semana.')).toBeVisible();
    await expect(sheet.getByText('8 semanas', { exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: /Comprar · .*29/ }).click();

    // Back from Stripe: the routines are in Routines.
    await expect(page.getByText('El programa «Fuerza en 8 semanas» ya está en Rutinas.')).toBeVisible();
    expect(sent.find(r => r.url.includes('trainer-pay'))?.body).toMatchObject({ action: 'buyProgram', programId: 'p1', platform: 'web' });
    await page.goto('/#/rutinas');
    await expect(page.getByRole('link', { name: /Fuerza en 8 semanas · Día A/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Fuerza en 8 semanas · Día B/ })).toBeVisible();
});

test('trainer programs: the trainer creates one from their routines', async ({ page }) => {
    const cloud = { row: null, pushed: [] as Record<string, unknown>[] };
    await mockAccount(page, cloud);
    const ME = '00000000-0000-0000-0000-0000000000aa';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const created: Record<string, unknown>[] = [];
    await page.route(/http:\/\/ai\.test\/(rest\/v1\/|functions\/v1\/trainer-pay)/, async route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const url = decodeURIComponent(req.url());
        if (!/trainer|program/.test(url)) return route.fallback();
        if (url.includes('trainer_applications')) {
            return route.fulfill({ headers: cors, json: {
                id: 't1', user_id: ME, name: 'Sebas Coach', specialty: 'Fuerza', bio: 'Diez años entrenando fuerza con gente real.',
                experience_years: 10, certifications: '', languages: 'es', price: '', contact: '+34600111222', country: 'México', status: 'approved',
                app_price: '', payment_url: '', price_cents: 4900, currency: 'usd', fee_percent: 25, payouts_ready: true, profile: null,
            } });
        }
        if (url.includes('trainer_programs')) {
            if (req.method() === 'POST') {
                created.push(req.postDataJSON() as Record<string, unknown>);
                return route.fulfill({ status: 201, headers: cors, json: [] });
            }
            return route.fulfill({ headers: cors, json: created.map((c, i) => ({ id: `p${i}`, published: true, ...c })) });
        }
        if (url.includes('my_program_sales')) return route.fulfill({ headers: cors, json: [] });
        if (url.includes('trainer-pay')) return route.fulfill({ headers: cors, json: { connected: true, ready: true, detailsSubmitted: true } });
        return route.fulfill({ headers: cors, json: [] });
    });
    await signUpWithAccount(page);
    await expect(page.getByText(/Copia en la nube/)).toBeVisible();
    await page.goto('/#/entrenadores/panel');

    await expect(page.getByText('Aún no tienes programas.')).toBeVisible();
    await page.getByRole('button', { name: 'Crear programa' }).click();
    const sheet = page.getByRole('dialog', { name: 'Crear programa' });
    await sheet.getByLabel('Nombre del programa').fill('Fuerza en 8 semanas');
    await sheet.getByLabel(/Descripción/).fill('Para ganar fuerza.');
    await sheet.getByLabel('Semanas').fill('8');
    await sheet.getByLabel(/Precio/).fill('29');
    await expect(sheet.getByRole('button', { name: 'Guardar programa' })).toBeDisabled();
    await sheet.getByRole('checkbox').first().click();
    await sheet.getByRole('button', { name: 'Guardar programa' }).click();
    await expect(page.getByText('Programa guardado')).toBeVisible();
    expect(created[0]).toMatchObject({ trainer_id: 't1', title: 'Fuerza en 8 semanas', weeks: 8, price_cents: 2900, currency: 'usd' });
    expect((created[0].routines as unknown[]).length).toBe(1);
    await expect(page.getByRole('listitem', { name: 'Fuerza en 8 semanas' })).toContainText('0 ventas');
});

test('guided: fat burning keeps an active clock that only stops in the rests', async ({ page }) => {
    await onboard(page, { goal: /Perder grasa/, setup: /En casa sin material/ });
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    await page.getByRole('button', { name: '¡Empezar ya!' }).click();

    // Working: the clock is on screen and running.
    const running = page.getByRole('timer', { name: /^Tiempo activo/ });
    await expect(running).toBeVisible();
    const before = await running.getAttribute('aria-label');
    await expect(running).not.toHaveAttribute('aria-label', before!, { timeout: 3000 });

    // Resting: it stops and says so.
    const set = page.getByRole('button', { name: 'Serie hecha' });
    if (await set.isVisible()) await set.click();
    else await page.getByRole('button', { name: 'Terminar' }).click();
    const paused = page.getByRole('timer', { name: /^En pausa · descanso/ });
    await expect(paused).toBeVisible();
    const frozen = await paused.getAttribute('aria-label');
    // Meanwhile the rest time runs.
    const resting = page.getByRole('timer', { name: /^Descanso: / });
    const restBefore = await resting.getAttribute('aria-label');
    await page.waitForTimeout(2200);
    await expect(paused).toHaveAttribute('aria-label', frozen!);
    expect(await resting.getAttribute('aria-label')).not.toBe(restBefore);

    // After the rest it carries on from where it stopped.
    await page.getByRole('button', { name: 'Saltar' }).click();
    await expect(page.getByRole('timer', { name: /^Tiempo activo/ })).toBeVisible();
    await page.getByRole('button', { name: 'Más opciones' }).first().click();
    await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('button', { name: 'Ver como lista' }).click();
    await expect(page.getByRole('timer', { name: /^Tiempo activo/ })).toBeVisible();
    await expect(page.getByRole('timer', { name: /^Descanso: 0:0[1-9]/ })).toBeVisible();

    // The summary keeps both times.
    await page.getByRole('button', { name: 'Terminar' }).first().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
    await expect(page.getByText('Tiempo activo')).toBeVisible();
    await expect(page.getByText('Descanso', { exact: true })).toBeVisible();
});

test('workout music: the music apps and my own playlist', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await page.getByRole('button', { name: 'Más opciones' }).first().click();
    await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('button', { name: 'Poner música' }).click();
    const sheet = page.getByRole('dialog', { name: 'Música para entrenar' });
    await expect(sheet.getByRole('button', { name: 'Spotify' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Apple Music' })).toBeVisible();
    await sheet.getByLabel('Enlace de tu playlist').fill('https://example.com/lista');
    await sheet.getByRole('button', { name: 'Guardar playlist' }).click();
    await expect(page.getByText('Ese enlace no es de Spotify, Apple Music ni YouTube.')).toBeVisible();
    await sheet.getByLabel('Enlace de tu playlist').fill('Mi lista: https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP');
    await sheet.getByRole('button', { name: 'Guardar playlist' }).click();
    await expect(page.getByText('Playlist guardada')).toBeVisible();
    await page.context().route('https://open.spotify.com/**', route => route.fulfill({ contentType: 'text/html', body: 'Spotify' }));
    const popup = page.waitForEvent('popup');
    await sheet.getByRole('button', { name: 'Mi playlist' }).click();
    const opened = await popup;
    await opened.waitForURL(/open\.spotify\.com\/playlist\/37i9dQZF1DX76Wlfdnj7AP/);
});

test('guided: cover, get ready, the exercise full screen, a full-screen rest, then save', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();

    // The cover of the session with its exercises.
    // (Wait for it first: the home screen behind it also has the session's name and "ejercicios".)
    await expect(page.getByRole('button', { name: '¡Empezar!' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cuerpo completo A' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Ejercicios \(\d+\)$/ })).toBeVisible();
    await expect(page.getByText('Intermedio')).toBeVisible();
    await page.getByRole('button', { name: '¡Empezar!' }).click();

    // Get ready, then the exercise.
    await expect(page.getByText('¡Prepárate!')).toBeVisible();
    await page.getByRole('button', { name: '¡Empezar ya!' }).click();
    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await expect(squat.getByText('Serie 1 de 3')).toBeVisible();
    await squat.getByLabel('Peso serie 1').fill('60');
    await squat.getByRole('button', { name: 'Subir el peso de la serie 1' }).click();
    await expect(squat.getByLabel('Peso serie 1')).toHaveValue('62,5');
    await squat.getByRole('button', { name: 'Una repetición más serie 1' }).click();
    await squat.getByRole('button', { name: 'Serie hecha' }).click();

    // Full-screen rest with the next set.
    const rest = page.getByRole('timer');
    await expect(rest).toContainText('Descanso');
    await expect(rest).toContainText('Serie 2 de 3');
    await expect(rest).toContainText('62,5 kg');
    await rest.getByRole('button', { name: 'Saltar' }).click();
    await expect(page.getByRole('region', { name: 'Sentadilla con barra' }).getByText('Serie 2 de 3')).toBeVisible();

    // The list shows the same workout; back to guided and finish.
    await page.getByRole('button', { name: 'Más opciones' }).first().click();
    await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('button', { name: 'Ver como lista' }).click();
    await expect(page.getByRole('region', { name: 'Sentadilla con barra' }).getByLabel('Peso serie 1')).toHaveValue('62,5');
    await page.getByRole('button', { name: 'Más opciones' }).first().click();
    await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('button', { name: 'Modo guiado' }).click();
    for (let i = 0; i < 6; i++) {
        const go = page.getByRole('button', { name: '¡Empezar ya!' });
        const skip = page.getByRole('button', { name: 'Saltar ejercicio' });
        await expect(go.or(skip)).toBeVisible();
        if (await go.isVisible()) await go.click();
        await skip.click();
    }
    await expect(page.getByRole('heading', { name: '¡Entreno completado!' })).toBeVisible();
    await page.getByRole('button', { name: 'Guardar entreno' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Terminar' }).click();
    await expect(page.getByText('Entreno guardado')).toBeVisible();
    await expect(page.getByText('60 × 7').or(page.getByText('62,5 × 7')).first()).toBeVisible();
});

test('injury mode: workouts avoid the sore zone and it can be ended; then a rest', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('button', { name: /Descanso o lesión/ }).click();
    await page.getByRole('radio', { name: 'Modo lesión' }).click();
    await expect(page.getByRole('button', { name: 'Activar modo lesión' })).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Rodillas' }).click();
    await page.getByRole('button', { name: 'Activar modo lesión' }).click();
    await expect(page.getByText('Modo lesión activado. Cuídate 🩹')).toBeVisible();

    // Home says so; the workout swaps the barbell squat.
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.getByTestId('pause-banner')).toContainText('cuidamos: Rodillas');
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await expect(page.getByText('Modo lesión (Rodillas): adaptamos este entreno')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sentadilla con barra' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Hip thrust' })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).first().click();

    // Ending it, then a 3-day rest.
    await page.getByTestId('pause-banner').click();
    await page.getByRole('button', { name: 'Terminar y volver a entrenar' }).click();
    await expect(page.getByTestId('pause-banner')).toHaveCount(0);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('button', { name: /Descanso o lesión/ }).click();
    await page.getByRole('radio', { name: '3 días' }).click();
    await page.getByRole('button', { name: 'Empezar descanso' }).click();
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.getByTestId('pause-banner')).toContainText('Modo descanso · quedan 3 días');
});

test('weekly summary: the page, its tip and the Sunday notification switch', async ({ page }) => {
    // A Monday: only the workouts read 0/3 (steps and water count the days so far).
    await page.clock.install({ time: new Date('2026-10-19T10:00:00') });
    await onboard(page);
    await startPlan(page);
    // Opened from Sunday's notification (and from Progress once there are workouts).
    await page.goto('/#/resumen');
    // Free: the summary is part of Premium, and so is its notification.
    await expect(page.getByText(/Tu semana en números/)).toBeVisible();
    await page.goto('/#/ajustes');
    await expect(page.getByRole('switch', { name: 'Resumen semanal · Premium' })).toHaveAttribute('aria-checked', 'false');
    await page.goto('/#/resumen');
    await goPremium(page);
    await expect(page.getByRole('heading', { name: 'Resumen semanal' })).toBeVisible();
    await expect(page.getByText('0/3')).toBeVisible();
    await expect(page.getByText('Empieza la semana con un entreno corto')).toBeVisible();
    await page.getByRole('radio', { name: 'Semana pasada' }).click();
    await expect(page.getByRole('radio', { name: 'Semana pasada' })).toHaveAttribute('aria-checked', 'true');
    await page.goto('/#/ajustes');
    await expect(page.getByRole('switch', { name: 'Resumen semanal' })).toHaveAttribute('aria-checked', 'true');
});

test('badges: an earned medal becomes a story to share', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.goto('/#/logros');
    // The first weigh-in (at sign-up) is a medal.
    await page.getByRole('button', { name: 'Compartir: Punto de partida' }).click();
    await expect(page.getByRole('img', { name: 'Vista previa de la insignia Punto de partida' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compartir en Instagram' })).toBeVisible();
    const gym = await page.getByRole('img', { name: 'Vista previa de la insignia Punto de partida' }).getAttribute('src');
    await page.getByRole('radio', { name: 'Liso' }).click();
    await expect.poll(() => page.getByRole('img', { name: 'Vista previa de la insignia Punto de partida' }).getAttribute('src')).not.toBe(gym);
    // Streak badges not reached yet can't be shared.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('streak-badge-7')).toBeDisabled();
});

test('guided: hands-free, the voice moves the workout on', async ({ page }) => {
    // A stand-in for the browser's speech recognizer: tests "say" words.
    await page.addInitScript(() => {
        const w = window as unknown as Record<string, unknown>;
        class FakeRecognition {
            onresult: ((e: unknown) => void) | null = null;
            onend: (() => void) | null = null;
            constructor() { w.__rec = this; }
            start() { w.__listening = true; }
            abort() { setTimeout(() => this.onend?.(), 10); }
        }
        w.SpeechRecognition = FakeRecognition;
        w.__say = (text: string) => (w.__rec as FakeRecognition | undefined)?.onresult?.({ resultIndex: 0, results: [[{ transcript: text }]] });
    });
    const say = (text: string) => page.evaluate(t => (window as unknown as { __say: (t: string) => void }).__say(t), text);
    await onboard(page);
    await startPlan(page);
    await goPremium(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await page.getByTestId('hands-free').click();
    await expect(page.getByText(/Manos libres activado/)).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __listening?: boolean }).__listening)).toBe(true);

    // "listo" starts, "listo" again after the countdown cue, "listo" logs the set.
    await say('listo');
    await expect(page.getByText('¡Prepárate!')).toBeVisible();
    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    await expect(async () => {
        await say('listo');
        await expect(squat.getByText('Serie 1 de 3')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 12_000 });
    await expect(async () => {
        await say('listo');
        await expect(page.getByRole('timer')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 8000 });
    // In the rest, "siguiente" skips it.
    await expect(async () => {
        await say('siguiente');
        await expect(squat.getByText('Serie 2 de 3')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 8000 });
});

test('the Fitness Life Edition store is in settings, not on the home screen', async ({ page, context }) => {
    await context.route(/fitnesslifeedition\.com/, route => route.fulfill({ body: '<title>Fitness Life Edition</title>' }));
    await onboard(page);
    await startPlan(page);
    // Home is for training: no store banner there.
    await expect(page.getByRole('button', { name: /Tienda Fitness Life Edition/ })).toHaveCount(0);
    await page.goto('/#/ajustes');
    const fromSettings = page.waitForEvent('popup');
    await page.getByRole('button', { name: /Tienda Fitness Life Edition/ }).click();
    const shop = await fromSettings;
    await shop.waitForLoadState();
    // The link carries the app users' discount and lands on the home page with the app's utm tags.
    expect(shop.url()).toContain('https://fitnesslifeedition.com/discount/APP10?redirect=%2F%3Futm_source%3Dfitness-life-app');
});

test('steps: log a past day by hand and see it in the history', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.goto('/#/movimiento');
    await page.getByRole('button', { name: 'Registrar pasos' }).click();
    const sheet = page.getByRole('dialog', { name: 'Registrar pasos' });
    await sheet.getByRole('button', { name: 'Día anterior' }).click();
    await expect(sheet.getByText('Ayer', { exact: true })).toBeVisible();
    await sheet.getByLabel('Pasos del día').fill('8.500');
    await sheet.getByRole('button', { name: 'Guardar pasos' }).click();
    await expect(page.getByText(/Guardado: 8[.,\s]?500 pasos/)).toBeVisible();
    await expect(sheet).toHaveCount(0);
    // The history shows yesterday; tapping it opens that day to change it.
    const yesterday = page.getByRole('button', { name: /^Ayer/ });
    await expect(yesterday).toContainText(/8[.,\s]?500/);
    await expect(page.getByText('Mejor día')).toBeVisible();
    await page.getByRole('button', { name: '30 días' }).click();
    await yesterday.click();
    await expect(sheet.getByText(/Ese día tienes 8[.,\s]?500 pasos/)).toBeVisible();
    await sheet.getByLabel('Pasos del día').fill('0');
    await sheet.getByRole('button', { name: 'Guardar pasos' }).click();
    await expect(yesterday).toContainText('–');
});

test('activity: today\'s workout and a stationary bike ride show under the steps, the ride by its time', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.evaluate(() => {
        const key = 'fitness-life:v1';
        const s = JSON.parse(localStorage.getItem(key)!);
        const now = Date.now();
        const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
        s.cardio = [{ id: 'ride', kind: 'bike', startedAt: iso(12), endedAt: iso(2), durationSec: 600, distanceM: 0, kcal: 47, source: 'gps' }];
        s.sessions = [{ id: 'leg', routineId: null, routineName: 'Pierna', startedAt: iso(60), endedAt: iso(20), sets: [] }, ...s.sessions];
        localStorage.setItem(key, JSON.stringify(s));
    });
    await page.goto('/#/movimiento');
    await page.reload();
    const today = page.getByRole('list', { name: 'Hoy' });
    await expect(today.getByRole('listitem')).toHaveCount(2);
    await expect(today.getByRole('listitem').first()).toContainText('Pierna');
    await expect(today.getByRole('listitem').first()).toContainText('40:00');
    await expect(today.getByRole('listitem').last()).toContainText(/10:00 · 47 kcal/);
    // In the history the indoor ride shows its time and calories, not "0.00 km · 0 km/h".
    await expect(page.getByRole('paragraph').filter({ hasText: /^10:00\s*· 47 kcal$/ })).toBeVisible();
    await expect(page.getByText(/0[.,]00 km/)).toHaveCount(0);
});

test('a finished 30-day challenge earns a store discount, and the streak protector covers one missed day', async ({ page, context }) => {
    await context.route(/fitnesslifeedition\.com/, route => route.fulfill({ body: '<title>Fitness Life Edition</title>' }));
    await onboard(page);
    await startPlan(page);
    // 26 days in a row with the app, except the day before yesterday, and the consistency challenge joined 29 days ago.
    await page.evaluate(() => {
        const key = 'fitness-life:v1';
        const s = JSON.parse(localStorage.getItem(key)!);
        const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const now = new Date();
        s.activeDays = Array.from({ length: 27 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))
            .filter((_, i) => i !== 2).map(local).reverse();
        s.challenges = [{ id: 'consistency', joinedAt: new Date(Date.now() - 29 * 86_400_000).toISOString() }];
        localStorage.setItem(key, JSON.stringify(s));
    });
    await page.goto('/#/retos');
    await page.reload();
    await expect(page.getByText('Premio: 15% en la tienda')).toBeVisible();
    await expect(page.getByText(/Código: CHALLENGE15/)).toBeVisible();
    const shop = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Usar mi premio' }).click();
    const reward = await shop;
    await reward.waitForLoadState();
    expect(reward.url()).toContain('fitnesslifeedition.com/discount/CHALLENGE15');

    // The missed day didn't break the streak.
    await page.goto('/#/actividad');
    await expect(page.getByText('Protector de racha')).toBeVisible();
    await expect(page.getByText(/26 días/).first()).toBeVisible();
});

test('first week: welcome challenge, travel workouts and the trial offer', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    // The welcome challenge: four steps in the first 7 days.
    await expect(page.getByText('Reto de bienvenida')).toBeVisible();
    await expect(page.getByText('0 de 4 hechos · quedan 7 días')).toBeVisible();

    // A travel workout starts in one tap, without touching the plan.
    await page.getByRole('link', { name: 'Rutinas' }).first().click();
    await expect(page.getByText('De viaje o en el hotel')).toBeVisible();
    await page.getByText('De viaje o en el hotel').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Empezar Hotel: cuerpo completo' }).click();
    await expect(page.getByText('Hotel: cuerpo completo').first()).toBeVisible();
    await expect(page.getByText('Sentadilla sin peso').first()).toBeVisible();

    // The trial offer after the plan has a clear way out.
    await page.goto('/#/premium?bienvenida');
    await expect(page.getByRole('heading', { name: '¡Tu plan está listo! 🎉' })).toBeVisible();
    await page.getByRole('button', { name: 'Ahora no' }).click();
    await expect(page.getByText('Reto de bienvenida')).toBeVisible();
});

test('december: the advent mini workout, how you feel today and the gym calculator', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 3, 10));
    await onboard(page);
    await startPlan(page);

    // Dec 3: today's 10-minute mini workout and the "25 days to Christmas" challenge.
    await expect(page.getByText('25 días hasta Navidad 🎄')).toBeVisible();
    await expect(page.getByText(/Día 3 de 25 · Mini entreno: abdomen/)).toBeVisible();
    await page.getByRole('button', { name: 'Empezar el mini entreno' }).click();
    await expect(page.getByText('Mini entreno: abdomen').first()).toBeVisible();

    // How do you feel today? It reshapes the workout from the plan, never stacking.
    await expect(page.getByText('¿Cómo te sientes hoy?')).toBeVisible();
    await expect(page.getByText('0/8 series')).toBeVisible();
    await page.getByRole('radio', { name: /Con energía/ }).click();
    await expect(page.getByText('0/9 series')).toBeVisible();
    await expect(page.getByText(/Una serie extra en el primer ejercicio/)).toBeVisible();
    await page.getByRole('radio', { name: /Cansado/ }).click();
    await expect(page.getByText('0/8 series')).toBeVisible();
    await page.getByRole('radio', { name: /Normal/ }).click();
    await expect(page.getByText('0/8 series')).toBeVisible();

    // The gym calculator in Routines: plates for a total, and a max from a set.
    await page.goto('/#/rutinas');
    await page.getByRole('button', { name: /Calculadora del gym/ }).click();
    await expect(page.getByText('Barra de 20 kg.')).toBeVisible();
    await page.getByLabel('Peso total en la barra').fill('100');
    await expect(page.getByText('25 + 15', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Peso máximo' }).click();
    await page.getByLabel('Peso', { exact: true }).fill('100');
    await page.getByLabel('Repeticiones').fill('5');
    await expect(page.getByText('116,7 kg').first()).toBeVisible();
    await expect(page.getByText('92,5 kg')).toBeVisible();

    // The challenge is on the Challenges page in its season.
    await page.goto('/#/retos');
    await expect(page.getByRole('article', { name: '25 días hasta Navidad' })).toBeVisible();
});

test('guided: how an exercise is done, step by step; a workout left open closes on its own', async ({ page }) => {
    await onboard(page);
    await startPlan(page);
    await page.getByRole('button', { name: 'Empezar entreno' }).click();
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    await page.getByRole('button', { name: '¡Empezar ya!' }).click();
    const squat = page.getByRole('region', { name: 'Sentadilla con barra' });
    // What to do, in plain words.
    await expect(squat.getByText(/^Haz \d+ repeticiones/)).toBeVisible();
    await page.getByRole('button', { name: 'Cómo se hace', exact: true }).click();
    const how = page.getByRole('dialog', { name: 'Sentadilla con barra' });
    await expect(how.getByText('Paso a paso')).toBeVisible();
    await expect(how.getByText(/^Con la barra sobre la parte alta de la espalda/)).toBeVisible();
    await expect(how.getByText('Lo más importante')).toBeVisible();
    await how.getByRole('button', { name: 'Cerrar' }).click();
    await squat.getByRole('button', { name: 'Serie hecha' }).click();

    // Left open since yesterday: the app saves and closes it on its own,
    // without counting the hours it sat open.
    await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('fitness-life:v1')!);
        const old = new Date(Date.now() - 26 * 3600_000).toISOString();
        s.active.startedAt = old;
        s.active.restEndsAt = null;
        for (const e of s.active.exercises) for (const set of e.sets) if (set.done) set.completedAt = old;
        localStorage.setItem('fitness-life:v1', JSON.stringify(s));
    });
    await page.reload();
    await expect(page.getByText('Tu entreno llevaba horas sin actividad: lo guardamos y lo cerramos por ti.')).toBeVisible();
    const saved = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('fitness-life:v1')!);
        const last = s.sessions[0];
        return { open: s.active !== null, minutes: (Date.parse(last.endedAt) - Date.parse(last.startedAt)) / 60_000 };
    });
    expect(saved.open).toBe(false);
    expect(saved.minutes).toBeLessThan(60);
});

test('every health number links to its sources (App Store 1.4.1)', async ({ page }) => {
    await onboard(page);
    // Already on the plan's daily calories, before the app opens.
    await page.getByRole('button', { name: 'Fuentes' }).click();
    await expect(page.getByRole('dialog', { name: 'Fuentes y referencias' }).getByRole('link', { name: /Mifflin/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver todas las fuentes' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await startPlan(page);
    await page.getByRole('link', { name: 'Nutrición', exact: true }).click();
    // Calories and protein: the formula and the guidelines behind them.
    await page.getByRole('button', { name: 'Fuentes' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Fuentes y referencias' });
    await expect(sheet.getByRole('link', { name: /Mifflin/ })).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/2305711/');
    await expect(sheet.getByRole('link', { name: /protein and exercise/ })).toBeVisible();
    // And the page with all of them.
    await sheet.getByRole('link', { name: 'Ver todas las fuentes' }).click();
    await expect(page.getByRole('heading', { name: 'Fuentes y referencias' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Recommended Amount of Sleep/ })).toBeVisible();
});
