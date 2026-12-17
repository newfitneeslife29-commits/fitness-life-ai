// Notifications about the free Premium promotion, to every phone with
// notifications on (signed-in accounts), each in its phone's language:
//   'start'     Premium is free until January 15, no card.
//   'reminder'  3 days left (on iPhone also: then the first month is free).
// Each phone gets each one once, and only while the promotion is on with its
// January 15 end (the texts name that date): moving or ending the promotion
// in app_config stops them.
//
// Called by the "Free Premium promotion" workflow, with the service role key.
// Deploy:  supabase functions deploy promo-push --no-verify-jwt
// Request: POST { campaign: 'start' | 'reminder', dryRun?: boolean }
//          → { sent, gone, failed, already, phones, byLang }
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { json } from '../_shared/cors.ts';
import { pushConfigured, sendPush } from '../_shared/push.ts';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY);

// The end the texts talk about: January 15, 2027, 11:59 p.m. New York time.
const PROMO_END = Date.parse('2027-01-16T04:59:59Z');

type Text = { title: string; body: string };
const START: Record<string, Text> = {
  es: { title: 'Premium gratis hasta el 15 de enero 🔥', body: 'Sin tarjeta y sin suscribirte. El entrenador IA, las calorías con una foto, el plan de comidas y todo Premium ya están desbloqueados.' },
  en: { title: 'Premium is free until January 15 🔥', body: 'No card, no subscription. The AI trainer, calories from a photo, the meal plan and all of Premium are already unlocked.' },
  pt: { title: 'Premium grátis até 15 de janeiro 🔥', body: 'Sem cartão e sem assinatura. O treinador IA, as calorias com uma foto, o plano de refeições e todo o Premium já estão liberados.' },
  fr: { title: "Premium gratuit jusqu'au 15 janvier 🔥", body: 'Sans carte ni abonnement. Le coach IA, les calories en photo, le plan de repas et tout Premium sont déjà débloqués.' },
  de: { title: 'Premium kostenlos bis 15. Januar 🔥', body: 'Ohne Karte, ohne Abo. KI-Trainer, Kalorien per Foto, Ernährungsplan und alles von Premium sind schon freigeschaltet.' },
  it: { title: 'Premium gratis fino al 15 gennaio 🔥', body: 'Senza carta e senza abbonamento. Il coach IA, le calorie con una foto, il piano pasti e tutto Premium sono già sbloccati.' },
  nl: { title: 'Premium gratis tot 15 januari 🔥', body: 'Zonder kaart en zonder abonnement. De AI-trainer, calorieën via een foto, het maaltijdplan en heel Premium zijn al ontgrendeld.' },
  pl: { title: 'Premium za darmo do 15 stycznia 🔥', body: 'Bez karty i bez subskrypcji. Trener AI, kalorie ze zdjęcia, plan posiłków i całe Premium są już odblokowane.' },
  tr: { title: "15 Ocak'a kadar Premium ücretsiz 🔥", body: 'Kart yok, abonelik yok. Yapay zekâ antrenörü, fotoğrafla kalori, yemek planı ve tüm Premium özellikleri açık.' },
  ru: { title: 'Premium бесплатно до 15 января 🔥', body: 'Без карты и без подписки. ИИ-тренер, калории по фото, план питания и весь Premium уже открыты.' },
  ja: { title: '1月15日までPremiumが無料 🔥', body: 'カード不要、登録不要。AIトレーナー、写真でカロリー計算、食事プランなどPremiumのすべてが使えます。' },
  ko: { title: '1월 15일까지 Premium 무료 🔥', body: '카드도 구독도 필요 없어요. AI 트레이너, 사진으로 칼로리 계산, 식단 플랜 등 Premium 전체가 열렸어요.' },
  zh: { title: '1月15日前 Premium 免费 🔥', body: '无需绑卡，无需订阅。AI 教练、拍照算热量、饮食计划等全部 Premium 功能已解锁。' },
  hi: { title: '15 जनवरी तक Premium मुफ़्त 🔥', body: 'न कार्ड, न सब्सक्रिप्शन। AI ट्रेनर, फ़ोटो से कैलोरी, मील प्लान और पूरा Premium अब अनलॉक है।' },
  id: { title: 'Premium gratis sampai 15 Januari 🔥', body: 'Tanpa kartu, tanpa langganan. Pelatih AI, kalori dari foto, rencana makan, dan semua Premium sudah terbuka.' },
};
const REMINDER: Record<string, Text> = {
  es: { title: 'Quedan 3 días de Premium gratis', body: 'Aprovecha el entrenador IA, el plan de comidas y todo Premium hasta el 15 de enero.' },
  en: { title: '3 days left of free Premium', body: 'Make the most of the AI trainer, the meal plan and all of Premium until January 15.' },
  pt: { title: 'Faltam 3 dias de Premium grátis', body: 'Aproveite o treinador IA, o plano de refeições e todo o Premium até 15 de janeiro.' },
  fr: { title: 'Plus que 3 jours de Premium gratuit', body: "Profitez du coach IA, du plan de repas et de tout Premium jusqu'au 15 janvier." },
  de: { title: 'Noch 3 Tage Premium gratis', body: 'Nutze KI-Trainer, Ernährungsplan und alles von Premium bis 15. Januar.' },
  it: { title: 'Ancora 3 giorni di Premium gratis', body: 'Sfrutta il coach IA, il piano pasti e tutto Premium fino al 15 gennaio.' },
  nl: { title: 'Nog 3 dagen gratis Premium', body: 'Haal alles uit de AI-trainer, het maaltijdplan en heel Premium tot 15 januari.' },
  pl: { title: 'Zostały 3 dni darmowego Premium', body: 'Korzystaj z trenera AI, planu posiłków i całego Premium do 15 stycznia.' },
  tr: { title: 'Ücretsiz Premium için son 3 gün', body: "Yapay zekâ antrenörü, yemek planı ve tüm Premium'un tadını 15 Ocak'a kadar çıkar." },
  ru: { title: 'Осталось 3 дня бесплатного Premium', body: 'Пользуйтесь ИИ-тренером, планом питания и всем Premium до 15 января.' },
  ja: { title: 'Premium無料はあと3日', body: '1月15日まで、AIトレーナーや食事プランなどPremiumをすべて使えます。' },
  ko: { title: 'Premium 무료가 3일 남았어요', body: '1월 15일까지 AI 트레이너, 식단 플랜 등 Premium을 마음껏 써 보세요.' },
  zh: { title: '免费 Premium 仅剩 3 天', body: '1月15日前，尽情使用 AI 教练、饮食计划和全部 Premium 功能。' },
  hi: { title: 'मुफ़्त Premium के 3 दिन बाकी', body: '15 जनवरी तक AI ट्रेनर, मील प्लान और पूरा Premium इस्तेमाल करें।' },
  id: { title: 'Premium gratis tinggal 3 hari', body: 'Manfaatkan pelatih AI, rencana makan, dan semua Premium sampai 15 Januari.' },
};
// iPhone only: the App Store's monthly plan starts with a free month for new
// subscribers (Google Play's trial isn't checked from here, so not promised).
const THEN_FREE_MONTH: Record<string, string> = {
  es: 'Después, el primer mes también es gratis.', en: 'After that, your first month is free too.', pt: 'Depois, o primeiro mês também é grátis.',
  fr: 'Ensuite, le premier mois est aussi offert.', de: 'Danach ist auch der erste Monat gratis.', it: 'Dopo, anche il primo mese è gratis.',
  nl: 'Daarna is ook de eerste maand gratis.', pl: 'Potem pierwszy miesiąc też jest za darmo.', tr: 'Sonrasında ilk ay da ücretsiz.',
  ru: 'После этого первый месяц тоже бесплатно.', ja: 'その後も最初の1か月は無料です。', ko: '그 후에도 첫 달은 무료예요.',
  zh: '之后首月同样免费。', hi: 'इसके बाद पहला महीना भी मुफ़्त है।', id: 'Setelah itu, bulan pertama juga gratis.',
};

const message = (campaign: string, lang: string | null, platform: string): Text => {
  const l = lang && START[lang] ? lang : 'es';
  if (campaign === 'start') return START[l];
  const r = REMINDER[l];
  return platform === 'ios' ? { title: r.title, body: `${r.body} ${THEN_FREE_MONTH[l]}` } : r;
};

// Only a key that can use the auth admin API (the service role key, in its
// old or new format) may send to everyone.
const isServiceKey = async (key: string) => {
  if (!key) return false;
  if (key === SERVICE_KEY) return true;
  const { error } = await createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } }).auth.admin.listUsers({ page: 1, perPage: 1 });
  return !error;
};

// Runs `fn` over `items`, `n` at a time.
const pool = async <T>(items: T[], n: number, fn: (item: T) => Promise<void>) => {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
};

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!(await isServiceKey(req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''))) return json({ error: 'Unauthorized' }, 401);
  const body = await req.json().catch(() => ({})) as { campaign?: string; dryRun?: boolean };
  const campaign = body.campaign;
  if (campaign !== 'start' && campaign !== 'reminder') return json({ error: 'bad_request' }, 400);

  const { data: config } = await admin.from('app_config').select('value').eq('key', 'premium_free_until').maybeSingle();
  const until = typeof config?.value === 'string' ? Date.parse(config.value) : NaN;
  if (!(until > Date.now())) return json({ skipped: 'promotion_off' });
  if (until !== PROMO_END) return json({ skipped: 'end_date_changed', until: config?.value });
  if (!pushConfigured.android && !pushConfigured.ios) return json({ skipped: 'push_not_configured' });

  // Every phone, in pages.
  const phones: { token: string; platform: string; lang: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('push_tokens').select('token, platform, lang').order('token').range(from, from + 999);
    if (error) return json({ error: error.message }, 500);
    phones.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const byLang: Record<string, number> = {};
  for (const p of phones) byLang[`${p.platform}:${p.lang ?? '-'}`] = (byLang[`${p.platform}:${p.lang ?? '-'}`] ?? 0) + 1;
  if (body.dryRun) return json({ dryRun: true, phones: phones.length, byLang, example: message(campaign, 'es', 'ios') });

  let sent = 0, failed = 0, already = 0;
  const gone: string[] = [];
  await pool(phones, 20, async phone => {
    // Once per phone and campaign.
    const { error } = await admin.from('push_sent').insert({ key: `promo:${campaign}:${phone.token.slice(0, 200)}` });
    if (error) {
      if (error.code === '23505') already++;
      else failed++;
      return;
    }
    const m = message(campaign, phone.lang, phone.platform);
    const result = await sendPush(phone.platform, phone.token, { ...m, link: '/premium', thread: 'promo', ttlSeconds: 20 * 3600 });
    if (result === 'sent') sent++;
    else if (result === 'gone') gone.push(phone.token);
    else {
      // Tried again on the next run.
      failed++;
      await admin.from('push_sent').delete().eq('key', `promo:${campaign}:${phone.token.slice(0, 200)}`);
    }
  });
  for (let i = 0; i < gone.length; i += 200) await admin.from('push_tokens').delete().in('token', gone.slice(i, i + 200));
  return json({ sent, gone: gone.length, failed, already, phones: phones.length, byLang });
});
