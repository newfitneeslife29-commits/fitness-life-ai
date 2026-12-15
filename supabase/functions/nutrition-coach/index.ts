// AI nutrition coach: the only place that holds the Anthropic API key.
//
// Deploy:  supabase functions deploy nutrition-coach
// Secrets: supabase secrets set ANTHROPIC_API_KEY=... REVENUECAT_SECRET_KEY=...
//          optional: FREE_MONTHLY_LIMIT=0 PREMIUM_MONTHLY_LIMIT=300 REVENUECAT_ENTITLEMENT=premium
//          SMOKE_TEST_TOKEN (set by the deploy workflow, lets its check run as Premium)
// Auth:    turn on anonymous sign-ins (Authentication → Sign In / Providers).
//          The app signs in anonymously; the same id is the RevenueCat app user id,
//          so the subscription (App Store, Google Play or web) is checked here.
//
// Request body (JSON), every answer carries `usage: { used, limit, premium }`:
//   { action: 'status' }                                            → { usage }
//   { action: 'chat', lang, context, messages: [{ role, text }] }  → { text, usage }
//   { action: 'estimate', lang, text }                              → { name, items, note, usage }
//   { action: 'photo', lang, image: base64 JPEG/PNG/WebP, mediaType, text? } → same as estimate
//   { action: 'trainer', lang, context, messages: [{ role, text }] } → { text, usage }  (personal trainer)
//   { action: 'routine', lang, context, text, exercises: [{ id, name, muscle, equipment, timed }] }
//       → { name, note, exercises: [{ exerciseId, sets, repMin, repMax, restSec }], usage }
//   { action: 'mealplan', lang, context, text?, mealsPerDay: 3..6 }
//       → { name, note, days: [{ meals: [{ slot, time, name, foods, kcal, protein, carbs, fat }] }] × 7, usage }
//       (always HTTP 200 once it starts: an error then comes as { error, status } in the body)
// During the free promotion (app_config premium_free_until) everyone is Premium,
// with usage.promo set for those who don't pay.
// Errors: 401 no session · 402 AI is Premium-only (offer Premium; free users get
// a few uses of each feature a month first, in usage.trials) · 429 Premium limit
//         · 422 declined · 400 bad input · 502/503 model errors.
import Anthropic from 'npm:@anthropic-ai/sdk@0.132.1';
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { corsHeaders, json } from '../_shared/cors.ts';
import {
  chatSystem, contextNote, ESTIMATE_SCHEMA, estimateSystem, MEAL_DAY_SCHEMA, MEAL_OUTLINE_SCHEMA, mealDaySystem, mealOutlineSystem, photoSystem, routineSchema, routineSystem,
  trainerNote, trainerSystem, LANGUAGE, type CoachContext, type Lang, type Macros, type TrainerContext,
} from './prompt.ts';
import { cleanMealPlan } from './mealplan.ts';
import { hasEntitlement } from './subscription.ts';

// Fast, low-cost model: a Premium user's whole month costs cents, so the
// subscription (4.99/month or 39.99/year) stays profitable.
const MODEL = 'claude-haiku-5-5';
// AI is what costs money, so it is only for Premium. The ceiling is a fair-use
// limit against abuse; normal use stays far below it.
const FREE_MONTHLY_LIMIT = Number(Deno.env.get('FREE_MONTHLY_LIMIT') ?? 0);
const PREMIUM_MONTHLY_LIMIT = Number(Deno.env.get('PREMIUM_MONTHLY_LIMIT') ?? 300);
// Free users try every AI feature before the paywall: this many uses a month
// of each one (the trainer and the nutrition coach answer more than once, so
// they get a real conversation). 0 turns a trial off.
const trialLimit = (name: string, fallback: number) => Number(Deno.env.get(name) ?? fallback);
const FREE_TRIALS: Record<string, number> = {
  trainer: trialLimit('FREE_TRAINER_LIMIT', 10),
  chat: trialLimit('FREE_COACH_LIMIT', 5),
  estimate: trialLimit('FREE_ESTIMATE_LIMIT', 3),
  photo: trialLimit('FREE_PHOTO_LIMIT', 3),
  routine: trialLimit('FREE_ROUTINE_LIMIT', 1),
  mealplan: trialLimit('FREE_MEALPLAN_LIMIT', 1),
};
const FREE_TRAINER_LIMIT = FREE_TRIALS.trainer;
const REVENUECAT_SECRET_KEY = Deno.env.get('REVENUECAT_SECRET_KEY') ?? '';
const ENTITLEMENT = Deno.env.get('REVENUECAT_ENTITLEMENT') ?? 'premium';
const MAX_MESSAGES = 20;
const MAX_CHARS = 2000;
// Random per deploy; only the deploy workflow knows it.
const SMOKE_TEST_TOKEN = Deno.env.get('SMOKE_TEST_TOKEN') ?? '';

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- Input validation ----------

const num = (v: unknown, max = 100_000) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : 0;
};
const macros = (v: unknown): Macros => {
  const m = (v ?? {}) as Record<string, unknown>;
  return { kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat) };
};
const langOf = (v: unknown): Lang => (typeof v === 'string' && Object.hasOwn(LANGUAGE, v) ? v as Lang : 'es');

const contextOf = (v: unknown): CoachContext => {
  const c = (v ?? {}) as Record<string, unknown>;
  const goal = c.goal === 'fuerza' || c.goal === 'salud' || c.goal === 'grasa' ? c.goal : 'musculo';
  // A number inside [min, max], rounded to one decimal, or null.
  const within = (x: unknown, min: number, max: number) => {
    const n = Number(x);
    return x !== null && x !== undefined && x !== '' && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : null;
  };
  return {
    goal,
    weightKg: within(c.weightKg, 20, 400),
    targets: c.targets ? macros(c.targets) : null,
    today: macros(c.today),
    trainedToday: c.trainedToday === true,
    sex: c.sex === 'hombre' || c.sex === 'mujer' ? c.sex : null,
    age: within(c.age, 13, 110),
    heightCm: within(c.heightCm, 100, 250),
    activity: c.activity === 'sedentario' || c.activity === 'ligero' || c.activity === 'moderado' || c.activity === 'alto' ? c.activity : null,
    targetWeightKg: within(c.targetWeightKg, 20, 400),
  };
};

const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? v as T : fallback);
const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

const trainerContextOf = (v: unknown): TrainerContext => {
  const c = (v ?? {}) as Record<string, unknown>;
  const base = contextOf(c);
  const days = Number(c.daysPerWeek);
  return {
    goal: base.goal,
    level: oneOf(c.level, ['principiante', 'intermedio', 'avanzado'] as const, 'principiante'),
    daysPerWeek: Number.isFinite(days) ? Math.min(7, Math.max(1, Math.round(days))) : 3,
    setup: oneOf(c.setup, ['gimnasio', 'mancuernas', 'casa'] as const, 'gimnasio'),
    limitations: Array.isArray(c.limitations)
      ? c.limitations.filter((l): l is string => ['rodillas', 'espalda', 'hombros', 'munecas'].includes(l as string))
        .map(l => ({ rodillas: 'knees', espalda: 'lower back', hombros: 'shoulders', munecas: 'wrists' })[l as 'rodillas'])
      : [],
    sex: base.sex,
    age: base.age,
    heightCm: base.heightCm,
    weightKg: base.weightKg,
    targetWeightKg: base.targetWeightKg,
    plan: clip(c.plan, 2500),
    history: clip(c.history, 3500),
  };
};

interface CatalogEntry { id: string; name: string; muscle: string; equipment: string; timed: boolean }

// The exercises the routine may use: the app's catalog, filtered to the user's equipment.
const catalogOf = (v: unknown): CatalogEntry[] => {
  if (!Array.isArray(v)) throw new HttpError(400, 'exercises must be an array');
  const list = v.slice(0, 150).flatMap(e => {
    const x = (e ?? {}) as Record<string, unknown>;
    const id = typeof x.id === 'string' && /^[a-z0-9-]{2,40}$/.test(x.id) ? x.id : null;
    return id ? [{ id, name: clip(x.name, 60), muscle: clip(x.muscle, 30), equipment: clip(x.equipment, 30), timed: x.timed === true }] : [];
  });
  if (list.length < 4) throw new HttpError(400, 'not enough exercises');
  return list;
};

// The conversation must start with the user and end with a new question.
const messagesOf = (v: unknown): Anthropic.MessageParam[] => {
  if (!Array.isArray(v)) throw new HttpError(400, 'messages must be an array');
  const list = v
    .slice(-MAX_MESSAGES)
    .filter(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role as 'user' | 'assistant', content: String(m.text).slice(0, MAX_CHARS) }));
  while (list.length && list[0].role !== 'user') list.shift();
  if (!list.length || list[list.length - 1].role !== 'user') throw new HttpError(400, 'the last message must be from the user');
  return list;
};

// ---------- Claude calls ----------

const textOf = (res: Anthropic.Message) => {
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'declined');
  return res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim();
};

async function chat(lang: Lang, context: CoachContext, messages: Anthropic.MessageParam[]) {
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    // Quick, conversational answers: low effort keeps the chat snappy.
    output_config: { effort: 'low' },
    system: [
      { type: 'text', text: chatSystem(lang) },
      { type: 'text', text: contextNote(context) },
    ],
    messages,
  });
  const text = textOf(res);
  if (!text) throw new HttpError(502, 'empty answer');
  return { text };
}

async function trainer(lang: Lang, context: TrainerContext, messages: Anthropic.MessageParam[]) {
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    // Training advice needs a bit more thought than small talk.
    output_config: { effort: 'medium' },
    system: [
      { type: 'text', text: trainerSystem(lang) },
      { type: 'text', text: trainerNote(context) },
    ],
    messages,
  });
  const answer = textOf(res);
  if (!answer) throw new HttpError(502, 'empty answer');
  return { text: answer };
}

const clamp = (v: unknown, min: number, max: number) => Math.min(max, Math.max(min, num(v, max)));

async function routine(lang: Lang, context: TrainerContext, request: string, catalog: CatalogEntry[]) {
  const listing = catalog.map(e => `- ${e.id}: ${e.name} (${e.muscle}, ${e.equipment}${e.timed ? ', timed in seconds' : ''})`).join('\n');
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: routineSchema(catalog.map(e => e.id)) } },
    system: [
      { type: 'text', text: routineSystem(lang) },
      { type: 'text', text: `${trainerNote(context)}\n\nExercise catalog (id: name):\n${listing}` },
    ],
    messages: [{ role: 'user', content: request }],
  });
  if (res.stop_reason === 'max_tokens') throw new HttpError(502, 'truncated');
  const raw = JSON.parse(textOf(res)) as { name?: unknown; note?: unknown; exercises?: unknown[] };
  const ids = new Set(catalog.map(e => e.id));
  const exercises = (raw.exercises ?? []).slice(0, 10).flatMap(e => {
    const x = e as Record<string, unknown>;
    if (typeof x.exerciseId !== 'string' || !ids.has(x.exerciseId)) return [];
    const repMin = clamp(x.repMin, 1, 120);
    return [{ exerciseId: x.exerciseId, sets: clamp(x.sets, 1, 6), repMin, repMax: Math.max(repMin, clamp(x.repMax, 1, 180)), restSec: clamp(x.restSec, 15, 300) }];
  });
  return { name: String(raw.name ?? '').slice(0, 60), note: String(raw.note ?? '').slice(0, 300), exercises };
}

// Two short steps instead of one long answer (which ran out of room and
// took over a minute): the outline of the week, then the 7 days in detail
// at the same time. A day that fails is filled in from the others.
// A step that runs out of room or fails gets one more try, with more room
// (the SDK already retries rate limits and server errors on its own).
// Plenty of room: with less (3000 for a day) the answer ran out of room and
// days came back without amounts.
async function structured<T>(system: string, note: string, content: string, schema: Record<string, unknown>): Promise<T> {
  let lastError: unknown;
  for (const maxTokens of [8000, 16000]) {
    try {
      const res = await anthropic.messages.create({
        model: MODEL,
        max_tokens: maxTokens,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        system: [{ type: 'text', text: system }, { type: 'text', text: note }],
        messages: [{ role: 'user', content }],
      });
      if (res.stop_reason === 'max_tokens') throw new HttpError(502, 'truncated');
      return JSON.parse(textOf(res)) as T;
    } catch (error) {
      console.error('nutrition-coach: meal plan step failed', error);
      lastError = error;
    }
  }
  throw lastError;
}

type OutlineMeal = { slot: string; time: string; name: string };

// The detail of the days must be back before this, counted from the start:
// the server stops a request at 150 s, and a cut answer is an error in the app.
const MEAL_PLAN_BUDGET_MS = 110_000;
const within = <T>(work: Promise<T>, until: number) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('out of time')), Math.max(until - Date.now(), 0));
  work.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});

async function mealPlan(lang: Lang, context: CoachContext, request: string, mealsPerDay: number) {
  const until = Date.now() + MEAL_PLAN_BUDGET_MS;
  const note = contextNote(context);
  const outline = await structured<{ name?: string; note?: string; days?: { meals?: OutlineMeal[] }[] }>(
    mealOutlineSystem(lang, mealsPerDay), note, request || 'Plan my meals for the week.', MEAL_OUTLINE_SCHEMA,
  );
  // Days stay in place (Monday first): an empty one is filled later, never shifts the rest.
  const days = (outline.days ?? []).slice(0, 7);
  if (!days.some(d => d.meals?.length)) return cleanMealPlan({ name: outline.name, note: outline.note, days: [] });
  const detailDay = (i: number) => within(structured<{ meals?: unknown[] }>(
    mealDaySystem(lang), note,
    `Day ${i + 1} of the week${request ? ` (the user asked: ${request})` : ''}. Detail these meals:\n${(days[i].meals ?? []).map(m => `- ${m.time} ${m.slot}: ${m.name}`).join('\n')}`,
    MEAL_DAY_SCHEMA,
  ), until);
  // All days at once (fastest), then one more try for any that failed while
  // there is time left.
  const detailed = await Promise.allSettled(days.map((d, i) => (d.meals?.length ? detailDay(i) : Promise.resolve({ meals: [] as unknown[] }))));
  const todo = days.flatMap((d, i) => (d.meals?.length ? [i] : []));
  for (const i of todo) {
    if (detailed[i].status === 'fulfilled' || until - Date.now() < 20_000) continue;
    [detailed[i]] = await Promise.allSettled([detailDay(i)]);
  }
  const failed = detailed.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
  if (failed.length) console.error(`nutrition-coach: ${failed.length} of ${days.length} meal plan days kept their outline`, failed[0].reason);
  // A day whose detail failed or ran late keeps its outline: the right meals,
  // without the amounts. The week is never thrown away once it is outlined.
  return cleanMealPlan({
    name: outline.name, note: outline.note,
    days: detailed.map((r, i) => (r.status === 'fulfilled' && r.value.meals?.length ? r.value : { meals: days[i].meals ?? [] })),
  });
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const MAX_IMAGE_BASE64 = 2_000_000; // about 1.5 MB; the app sends ~200 KB

async function estimate(lang: Lang, description: string, photo?: { data: string; mediaType: ImageType }) {
  const content: Anthropic.ContentBlockParam[] = photo
    ? [
      { type: 'image', source: { type: 'base64', media_type: photo.mediaType, data: photo.data } },
      { type: 'text', text: description || 'Estimate this meal.' },
    ]
    : [{ type: 'text', text: description }];
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESTIMATE_SCHEMA } },
    system: photo ? photoSystem(lang) : estimateSystem(lang),
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason === 'max_tokens') throw new HttpError(502, 'truncated');
  const raw = JSON.parse(textOf(res)) as { name?: unknown; items?: unknown[]; note?: unknown };
  return {
    name: String(raw.name ?? '').slice(0, 80),
    note: String(raw.note ?? '').slice(0, 300),
    items: (raw.items ?? []).slice(0, 30).map(i => {
      const item = i as Record<string, unknown>;
      return { name: String(item.name ?? '').slice(0, 80), grams: num(item.grams, 5000), ...macros(item) };
    }),
  };
}

// ---------- Subscription and quota ----------

// RevenueCat knows every store the user may have paid in. If it can't be
// reached, the user gets the free allowance rather than an error.
async function isPremium(userId: string) {
  if (!REVENUECAT_SECRET_KEY) return false;
  try {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${REVENUECAT_SECRET_KEY}` },
    });
    if (!res.ok) throw new Error(`RevenueCat ${res.status} for ${userId}`);
    return hasEntitlement(await res.json(), ENTITLEMENT);
  } catch (error) {
    console.error('nutrition-coach: subscription check failed', error);
    return false;
  }
}

// Free Premium promotion: Premium for everyone until public.app_config's
// premium_free_until (the app reads the same row). Read at most once a minute.
let promoCache: { until: number | null; at: number } | null = null;
async function promoActive() {
  if (!promoCache || Date.now() - promoCache.at > 60_000) {
    const { data, error } = await admin.from('app_config').select('value').eq('key', 'premium_free_until').maybeSingle();
    if (error) {
      console.error('nutrition-coach: promotion check failed', error);
      return false;
    }
    const until = typeof data?.value === 'string' ? Date.parse(data.value) : NaN;
    promoCache = { until: Number.isNaN(until) ? null : until, at: Date.now() };
  }
  return promoCache.until !== null && Date.now() <= promoCache.until;
}

interface Usage {
  used: number;
  limit: number;
  premium: boolean;
  // Premium only because of the free promotion (not paid).
  promo?: boolean;
  // Free users: the personal trainer questions they can still try this month
  // (kept for app versions before `trials`).
  trial?: { used: number; limit: number };
  // Free users: each AI feature's uses this month, by action.
  trials?: Record<string, { used: number; limit: number }>;
}

// Requests this month (all AI actions, or the ones matching `action`).
const usedThisMonth = async (userId: string, action = 'nutrition_%') => {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const { count, error } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .like('action', action)
    .gte('created_at', since.toISOString());
  if (error) throw error;
  return count ?? 0;
};

async function usageOf(userId: string, smokeTest: boolean): Promise<Usage> {
  const [paid, promo, used] = await Promise.all([smokeTest || isPremium(userId), promoActive(), usedThisMonth(userId)]);
  const premium = paid || promo;
  const usage: Usage = { used, limit: premium ? PREMIUM_MONTHLY_LIMIT : FREE_MONTHLY_LIMIT, premium };
  if (premium && !paid) usage.promo = true;
  if (!premium) {
    const actions = Object.entries(FREE_TRIALS).filter(([, limit]) => limit > 0);
    const counts = await Promise.all(actions.map(([action]) => usedThisMonth(userId, `nutrition_${action}`)));
    usage.trials = Object.fromEntries(actions.map(([action, limit], i) => [action, { used: counts[i], limit }]));
    if (FREE_TRAINER_LIMIT > 0) usage.trial = usage.trials.trainer;
  }
  return usage;
}

const checkQuota = (usage: Usage) => {
  if (usage.used < usage.limit) return;
  throw usage.premium ? new HttpError(429, 'monthly limit reached') : new HttpError(402, 'premium required');
};

// Counts this request before asking the model, so many requests at once can't
// go past the limit. Returns how to give it back if the model fails.
const reserve = async (userId: string, usage: Usage, action: string) => {
  // A free user trying a feature: counted against its trial, not the plan.
  const trial = !usage.premium ? usage.trials?.[action] ?? null : null;
  const quota: Usage = trial ? { used: trial.used, limit: trial.limit, premium: false } : usage;
  checkQuota(quota);
  const { data, error } = await admin.from('ai_usage').insert({ user_id: userId, action: `nutrition_${action}` }).select('id').single();
  if (error) throw error;
  const release = async () => { await admin.from('ai_usage').delete().eq('id', data.id); };
  if (await usedThisMonth(userId, trial ? `nutrition_${action}` : 'nutrition_%') > quota.limit) {
    await release();
    checkQuota({ ...quota, used: quota.limit });
  }
  return release;
};

// The usage to send back after one more request of `action`.
const after = (usage: Usage, action: string): Usage => ({
  ...usage,
  used: usage.used + 1,
  ...(usage.trial && action === 'trainer' ? { trial: { ...usage.trial, used: usage.trial.used + 1 } } : {}),
  ...(usage.trials?.[action] ? { trials: { ...usage.trials, [action]: { ...usage.trials[action], used: usage.trials[action].used + 1 } } } : {}),
});

// ---------- Handler ----------

// What the app gets for an error: the HTTP status and a short code.
const failure = (error: unknown, usage?: Usage): { status: number; body: Record<string, unknown> } => {
  if (error instanceof HttpError) return { status: error.status, body: { error: error.message, usage } };
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError || error instanceof Anthropic.APIConnectionError) {
    console.error('nutrition-coach: model unavailable', error);
    return { status: 503, body: { error: 'busy' } };
  }
  console.error('nutrition-coach error', error);
  // Why the model refused, without secrets (e.g. "401 authentication_error"):
  // the deploy's smoke test prints it, so a key or billing problem is clear.
  if (error instanceof Anthropic.APIError) {
    const type = (error.error as { error?: { type?: string } } | undefined)?.error?.type ?? '';
    return { status: 500, body: { error: 'failed', cause: `${error.status ?? ''} ${type}`.trim() } };
  }
  return { status: 500, body: { error: 'failed' } };
};

// For answers that take long (the meal plan): the response starts at once and
// sends a space every few seconds until the JSON is ready, so phones don't
// drop a request that stays silent for a minute. Leading spaces are valid
// JSON. An error comes in the body as { error, status }.
const keepAlive = (work: () => Promise<object>, usage: Usage) => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const ping = setInterval(() => controller.enqueue(encoder.encode(' ')), 5000);
      let out: object;
      try {
        out = await work();
      } catch (error) {
        const { status, body } = failure(error, usage);
        out = { ...body, status };
      }
      clearInterval(ping);
      controller.enqueue(encoder.encode(JSON.stringify(out)));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ error: 'Unauthorized' }, 401);

  let usage: Usage | undefined;
  let release: (() => Promise<void>) | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    const lang = langOf(body.lang);
    const smokeTest = SMOKE_TEST_TOKEN.length >= 32 && req.headers.get('x-smoke-test') === SMOKE_TEST_TOKEN;
    usage = await usageOf(user.id, smokeTest);
    if (body.action === 'status') return json({ usage });

    let result: object;
    if (body.action === 'chat') {
      const messages = messagesOf(body.messages);
      release = await reserve(user.id, usage, body.action);
      result = await chat(lang, contextOf(body.context), messages);
    } else if (body.action === 'trainer') {
      const messages = messagesOf(body.messages);
      release = await reserve(user.id, usage, body.action);
      result = await trainer(lang, trainerContextOf(body.context), messages);
    } else if (body.action === 'routine') {
      const request = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
      if (request.length < 3) throw new HttpError(400, 'describe the routine');
      const catalog = catalogOf(body.exercises);
      release = await reserve(user.id, usage, body.action);
      result = await routine(lang, trainerContextOf(body.context), request, catalog);
    } else if (body.action === 'mealplan') {
      const request = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
      const perDay = Number(body.mealsPerDay);
      const mealsPerDay = Number.isFinite(perDay) ? Math.min(6, Math.max(3, Math.round(perDay))) : 4;
      const giveBack = await reserve(user.id, usage, 'mealplan');
      const known = usage;
      return keepAlive(async () => {
        try {
          const plan = await mealPlan(lang, contextOf(body.context), request, mealsPerDay);
          return { ...plan, usage: { ...known, used: known.used + 1 } };
        } catch (e) {
          await giveBack();
          throw e;
        }
      }, known);
    } else if (body.action === 'estimate') {
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
      if (text.length < 3) throw new HttpError(400, 'describe the meal');
      release = await reserve(user.id, usage, body.action);
      result = await estimate(lang, text);
    } else if (body.action === 'photo') {
      const data = typeof body.image === 'string' ? body.image : '';
      const mediaType = IMAGE_TYPES.find(t => t === body.mediaType);
      if (!mediaType || data.length < 100 || data.length > MAX_IMAGE_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(data)) {
        throw new HttpError(400, 'send a JPEG, PNG or WebP photo');
      }
      const note = typeof body.text === 'string' ? body.text.trim().slice(0, 300) : '';
      release = await reserve(user.id, usage, body.action);
      result = await estimate(lang, note, { data, mediaType });
    } else {
      throw new HttpError(400, 'unknown action');
    }
    return json({ ...result, usage: after(usage, body.action) });
  } catch (error) {
    await release?.().catch(() => {});
    const { status, body } = failure(error, usage);
    return json(body, status);
  }
});
