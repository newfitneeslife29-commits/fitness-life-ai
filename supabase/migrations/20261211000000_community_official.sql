-- The official community account ("Equipo Fitness Life") and its automatic
-- posts, so the community isn't empty while the app grows. One account of
-- the house, marked as official in the app: no fake users.
-- Idempotent: runs on every deploy.
--
-- - It posts twice a day (7:00 and 18:00, New York time) from a bank of 30
--   posts, in order, without repeating until the bank is used up; each post
--   in Spanish, English and Portuguese, and each person sees the one in the
--   app's language (other languages: English).
-- - In January (the 21-day challenge), one more at 12:00 on days 1, 2, 3, 4,
--   5, 7, 14 and 21.
-- - A pinned welcome post.
-- The account itself is made by "Deploy backend" (it needs the auth admin
-- API), which then calls community_official_setup(). To change the hours or
-- turn it off: Table Editor → community_bot_settings.

-- Official profiles: set only from the server, never from the app.
alter table public.community_profiles add column if not exists is_official boolean not null default false;
-- A post's language (only the official ones have it) and whether it is pinned.
alter table public.community_posts add column if not exists lang text;
alter table public.community_posts add column if not exists pinned boolean not null default false;
do $$ begin
  alter table public.community_posts add constraint community_posts_lang check (lang is null or lang ~ '^[a-z]{2}$');
exception when duplicate_object then null;
end $$;
create index if not exists community_posts_pinned_idx on public.community_posts (created_at desc) where pinned;

-- People in the app (roles anon and authenticated) can't make themselves
-- official nor pin posts.
create or replace function public.community_keep_official() returns trigger
language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_table_name = 'community_profiles' then
      new.is_official := case when tg_op = 'UPDATE' then old.is_official else false end;
    else
      new.pinned := false;
      new.lang := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists community_profiles_keep_official on public.community_profiles;
create trigger community_profiles_keep_official before insert or update on public.community_profiles
  for each row execute function public.community_keep_official();
drop trigger if exists community_posts_keep_official on public.community_posts;
create trigger community_posts_keep_official before insert or update on public.community_posts
  for each row execute function public.community_keep_official();

-- The posts the official account publishes: series 'daily' (in order of
-- position), 'challenge' (position = day of January) and 'welcome'.
create table if not exists public.community_bot_bank (
  series text not null check (series in ('daily', 'challenge', 'welcome')),
  position int not null,
  lang text not null check (lang in ('es', 'en', 'pt')),
  kind text not null default 'general',
  body text not null check (char_length(body) <= 1000),
  primary key (series, position, lang)
);
create table if not exists public.community_bot_settings (
  id int primary key default 1 check (id = 1),
  official_id uuid references public.community_profiles (id) on delete set null,
  enabled boolean not null default true,
  tz text not null default 'America/New_York',
  hours int[] not null default '{7,18}',
  challenge_hour int not null default 12,
  -- The next daily post (1 to the size of the bank).
  next_daily int not null default 1
);
insert into public.community_bot_settings (id) values (1) on conflict do nothing;
-- What was already posted, so a slot is never posted twice.
create table if not exists public.community_bot_runs (
  slot text primary key,
  created_at timestamptz not null default now()
);
alter table public.community_bot_bank enable row level security;
alter table public.community_bot_settings enable row level security;
alter table public.community_bot_runs enable row level security;

insert into public.community_bot_bank (series, position, lang, kind, body) values
  ('daily', 1, 'es', 'question', $b$¡Buenos días, equipo! 💪 ¿Hoy toca piernas, pecho o descanso? Cuéntanos tu entreno de hoy.$b$),
  ('daily', 1, 'en', 'question', $b$Good morning, team! 💪 Legs, chest or rest day today? Tell us about your workout.$b$),
  ('daily', 1, 'pt', 'question', $b$Bom dia, equipe! 💪 Hoje é dia de perna, peito ou descanso? Conta pra gente o seu treino de hoje.$b$),
  ('daily', 2, 'es', 'general', $b$Reto del día: 50 sentadillas. ¿Quién se apunta? Comenta «LISTO» cuando termines ✅$b$),
  ('daily', 2, 'en', 'general', $b$Today's challenge: 50 squats. Who's in? Comment "DONE" when you finish ✅$b$),
  ('daily', 2, 'pt', 'general', $b$Desafio do dia: 50 agachamentos. Quem topa? Comente «FEITO» quando terminar ✅$b$),
  ('daily', 3, 'es', 'question', $b$¿Qué desayunaste hoy? Sube tu foto 📸 La foto de comida con IA te dice las calorías en segundos.$b$),
  ('daily', 3, 'en', 'question', $b$What did you have for breakfast today? Share your photo 📸 The AI meal photo tells you the calories in seconds.$b$),
  ('daily', 3, 'pt', 'question', $b$O que você comeu no café da manhã hoje? Poste sua foto 📸 A foto de refeição com IA mostra as calorias em segundos.$b$),
  ('daily', 4, 'es', 'tip', $b$Tip rápido: la proteína en cada comida ayuda a cuidar el músculo. ¿Ya cumpliste la tuya hoy?$b$),
  ('daily', 4, 'en', 'tip', $b$Quick tip: protein at every meal helps protect your muscle. Have you hit yours today?$b$),
  ('daily', 4, 'pt', 'tip', $b$Dica rápida: proteína em cada refeição ajuda a preservar o músculo. Já bateu a sua hoje?$b$),
  ('daily', 5, 'es', 'question', $b$Pregunta seria 😄 ¿Entrenas con música o sin música? ¿Qué escuchas?$b$),
  ('daily', 5, 'en', 'question', $b$Serious question 😄 Do you train with music or without? What do you listen to?$b$),
  ('daily', 5, 'pt', 'question', $b$Pergunta séria 😄 Você treina com música ou sem? O que você escuta?$b$),
  ('daily', 6, 'es', 'general', $b$Reto del día: 1 minuto de plancha. ¿Aguantas? Cuéntanos tu tiempo ⏱️$b$),
  ('daily', 6, 'en', 'general', $b$Today's challenge: a 1-minute plank. Can you hold it? Tell us your time ⏱️$b$),
  ('daily', 6, 'pt', 'general', $b$Desafio do dia: 1 minuto de prancha. Você aguenta? Conta pra gente o seu tempo ⏱️$b$),
  ('daily', 7, 'es', 'question', $b$¿Cuánta agua llevas hoy? 💧 Meta: 8 vasos. Comenta cuántos llevas.$b$),
  ('daily', 7, 'en', 'question', $b$How much water have you had today? 💧 Goal: 8 glasses. Comment how many so far.$b$),
  ('daily', 7, 'pt', 'question', $b$Quanta água você já bebeu hoje? 💧 Meta: 8 copos. Comente quantos já foram.$b$),
  ('daily', 8, 'es', 'tip', $b$Error común: bajar el peso demasiado rápido en la sentadilla. Controla la bajada, 2 segundos. ¿Lo habías notado?$b$),
  ('daily', 8, 'en', 'tip', $b$Common mistake: dropping too fast in the squat. Control the way down, 2 seconds. Had you noticed?$b$),
  ('daily', 8, 'pt', 'tip', $b$Erro comum: descer rápido demais no agachamento. Controle a descida, 2 segundos. Você já tinha reparado?$b$),
  ('daily', 9, 'es', 'question', $b$Muéstranos tu plato de hoy 🍽️ ¿Qué cocinaste?$b$),
  ('daily', 9, 'en', 'question', $b$Show us your plate today 🍽️ What did you cook?$b$),
  ('daily', 9, 'pt', 'question', $b$Mostra pra gente o seu prato de hoje 🍽️ O que você cozinhou?$b$),
  ('daily', 10, 'es', 'question', $b$¿Cuál es tu ejercicio favorito y cuál odias? 😅 Empiezo yo: favorito, peso muerto. Odiado, burpees.$b$),
  ('daily', 10, 'en', 'question', $b$What's your favorite exercise, and which one do you hate? 😅 I'll go first: favorite, deadlift. Hated, burpees.$b$),
  ('daily', 10, 'pt', 'question', $b$Qual é o seu exercício favorito e qual você odeia? 😅 Começo eu: favorito, levantamento terra. Odiado, burpee.$b$),
  ('daily', 11, 'es', 'general', $b$Reto del día: 30 flexiones, como puedas, en las series que necesites. ¿Quién entra?$b$),
  ('daily', 11, 'en', 'general', $b$Today's challenge: 30 push-ups, any way you can, in as many sets as you need. Who's in?$b$),
  ('daily', 11, 'pt', 'general', $b$Desafio do dia: 30 flexões, do jeito que der, em quantas séries precisar. Quem topa?$b$),
  ('daily', 12, 'es', 'tip', $b$Tip de nutrición: no tienes que eliminar el arroz ni la arepa. La clave es la porción y acompañarlo con proteína y vegetales.$b$),
  ('daily', 12, 'en', 'tip', $b$Nutrition tip: you don't have to cut out rice or bread. The key is the portion, with protein and vegetables on the side.$b$),
  ('daily', 12, 'pt', 'tip', $b$Dica de nutrição: você não precisa cortar o arroz nem o pão. O segredo é a porção, com proteína e legumes junto.$b$),
  ('daily', 13, 'es', 'question', $b$¿Entrenaste hoy o es día de descanso? Sin culpa, el descanso también es progreso 😴$b$),
  ('daily', 13, 'en', 'question', $b$Did you train today or is it a rest day? No guilt: rest is progress too 😴$b$),
  ('daily', 13, 'pt', 'question', $b$Treinou hoje ou é dia de descanso? Sem culpa: descanso também é progresso 😴$b$),
  ('daily', 14, 'es', 'question', $b$Pregunta del día: ¿gym, casa o parque? ¿Dónde entrenas tú?$b$),
  ('daily', 14, 'en', 'question', $b$Question of the day: gym, home or park? Where do you train?$b$),
  ('daily', 14, 'pt', 'question', $b$Pergunta do dia: academia, casa ou parque? Onde você treina?$b$),
  ('daily', 15, 'es', 'general', $b$Reto del día: camina 20 minutos después de comer. Pequeño hábito, gran diferencia 🚶$b$),
  ('daily', 15, 'en', 'general', $b$Today's challenge: walk for 20 minutes after a meal. Small habit, big difference 🚶$b$),
  ('daily', 15, 'pt', 'general', $b$Desafio do dia: caminhe 20 minutos depois de comer. Pequeno hábito, grande diferença 🚶$b$),
  ('daily', 16, 'es', 'question', $b$¿Ya viste tu progreso esta semana? 📈 Revisa tus récords en la app y cuéntanos uno.$b$),
  ('daily', 16, 'en', 'question', $b$Have you checked your progress this week? 📈 Look at your records in the app and tell us one.$b$),
  ('daily', 16, 'pt', 'question', $b$Já viu seu progresso esta semana? 📈 Confira seus recordes no app e conta um pra gente.$b$),
  ('daily', 17, 'es', 'tip', $b$Tip rápido: duerme 7–8 horas. El músculo se construye descansando, no solo entrenando.$b$),
  ('daily', 17, 'en', 'tip', $b$Quick tip: sleep 7–8 hours. Muscle is built while you rest, not only while you train.$b$),
  ('daily', 17, 'pt', 'tip', $b$Dica rápida: durma 7–8 horas. O músculo se constrói descansando, não só treinando.$b$),
  ('daily', 18, 'es', 'question', $b$Sube tu foto de comida de hoy y deja que la IA haga las cuentas 📸 ¿Te sorprendió algún número?$b$),
  ('daily', 18, 'en', 'question', $b$Share a photo of today's meal and let the AI do the math 📸 Did any number surprise you?$b$),
  ('daily', 18, 'pt', 'question', $b$Poste a foto da sua refeição de hoje e deixe a IA fazer as contas 📸 Algum número te surpreendeu?$b$),
  ('daily', 19, 'es', 'question', $b$¿Cuál es tu meta de este mes: bajar grasa, ganar músculo o crear el hábito? Cuéntanos 👇$b$),
  ('daily', 19, 'en', 'question', $b$What's your goal this month: lose fat, build muscle or build the habit? Tell us 👇$b$),
  ('daily', 19, 'pt', 'question', $b$Qual é a sua meta deste mês: perder gordura, ganhar músculo ou criar o hábito? Conta pra gente 👇$b$),
  ('daily', 20, 'es', 'general', $b$Reto del día: 100 saltos de cuerda o jumping jacks. ¿En cuánto tiempo lo haces?$b$),
  ('daily', 20, 'en', 'general', $b$Today's challenge: 100 jump-rope skips or jumping jacks. How long does it take you?$b$),
  ('daily', 20, 'pt', 'general', $b$Desafio do dia: 100 pulos de corda ou polichinelos. Em quanto tempo você faz?$b$),
  ('daily', 21, 'es', 'tip', $b$Error común: entrenar siempre lo mismo. Cambia un ejercicio esta semana y siente la diferencia.$b$),
  ('daily', 21, 'en', 'tip', $b$Common mistake: always doing the same workout. Swap one exercise this week and feel the difference.$b$),
  ('daily', 21, 'pt', 'tip', $b$Erro comum: treinar sempre igual. Troque um exercício esta semana e sinta a diferença.$b$),
  ('daily', 22, 'es', 'question', $b$¿Qué te motiva en los días sin ganas? Tu respuesta puede ayudar a alguien hoy ❤️$b$),
  ('daily', 22, 'en', 'question', $b$What keeps you going on the days you don't feel like it? Your answer could help someone today ❤️$b$),
  ('daily', 22, 'pt', 'question', $b$O que te motiva nos dias sem vontade? Sua resposta pode ajudar alguém hoje ❤️$b$),
  ('daily', 23, 'es', 'tip', $b$Tip de nutrición: ten una proteína lista en la nevera (huevos cocidos, pollo, yogur griego) y no caes en antojos.$b$),
  ('daily', 23, 'en', 'tip', $b$Nutrition tip: keep a ready protein in the fridge (boiled eggs, chicken, Greek yogurt) and cravings won't win.$b$),
  ('daily', 23, 'pt', 'tip', $b$Dica de nutrição: tenha uma proteína pronta na geladeira (ovos cozidos, frango, iogurte grego) e você não cai nas vontades.$b$),
  ('daily', 24, 'es', 'question', $b$Pregunta del día: ¿entrenas en la mañana o en la noche? 🌅🌙$b$),
  ('daily', 24, 'en', 'question', $b$Question of the day: do you train in the morning or at night? 🌅🌙$b$),
  ('daily', 24, 'pt', 'question', $b$Pergunta do dia: você treina de manhã ou à noite? 🌅🌙$b$),
  ('daily', 25, 'es', 'general', $b$Reto del día: sin bebidas azucaradas hoy. Solo agua. ¿Quién aguanta? 💧$b$),
  ('daily', 25, 'en', 'general', $b$Today's challenge: no sugary drinks today. Just water. Who can do it? 💧$b$),
  ('daily', 25, 'pt', 'general', $b$Desafio do dia: nada de bebidas açucaradas hoje. Só água. Quem aguenta? 💧$b$),
  ('daily', 26, 'es', 'question', $b$Muéstranos tu rincón de entreno en casa 🏠 No importa el tamaño, importa la constancia.$b$),
  ('daily', 26, 'en', 'question', $b$Show us your home workout corner 🏠 Size doesn't matter, consistency does.$b$),
  ('daily', 26, 'pt', 'question', $b$Mostra pra gente o seu cantinho de treino em casa 🏠 O tamanho não importa, a constância sim.$b$),
  ('daily', 27, 'es', 'question', $b$¿Cuál fue tu primer logro desde que empezaste? Celébralo aquí 🎉$b$),
  ('daily', 27, 'en', 'question', $b$What was your first win since you started? Celebrate it here 🎉$b$),
  ('daily', 27, 'pt', 'question', $b$Qual foi a sua primeira conquista desde que começou? Comemore aqui 🎉$b$),
  ('daily', 28, 'es', 'tip', $b$Tip rápido: calienta 5 minutos antes de entrenar. Tus articulaciones te lo agradecen.$b$),
  ('daily', 28, 'en', 'tip', $b$Quick tip: warm up for 5 minutes before training. Your joints will thank you.$b$),
  ('daily', 28, 'pt', 'tip', $b$Dica rápida: aqueça 5 minutos antes de treinar. Suas articulações agradecem.$b$),
  ('daily', 29, 'es', 'general', $b$Invita a un amigo a entrenar contigo esta semana 👥 En la app, si tu amigo se registra, ambos ganan una semana Premium gratis.$b$),
  ('daily', 29, 'en', 'general', $b$Invite a friend to train with you this week 👥 In the app, if your friend signs up, you both get a free week of Premium.$b$),
  ('daily', 29, 'pt', 'general', $b$Convide um amigo para treinar com você esta semana 👥 No app, se seu amigo se cadastrar, os dois ganham uma semana de Premium grátis.$b$),
  ('daily', 30, 'es', 'question', $b$Cierre de semana: ¿cómo te fue? Una palabra para tu semana 👇 La mía: CONSTANCIA.$b$),
  ('daily', 30, 'en', 'question', $b$Week wrap-up: how did it go? One word for your week 👇 Mine: CONSISTENCY.$b$),
  ('daily', 30, 'pt', 'question', $b$Fechamento da semana: como foi? Uma palavra para a sua semana 👇 A minha: CONSTÂNCIA.$b$),
  ('challenge', 1, 'es', 'general', $b$¡Arrancó el reto de 21 días! 🔥 Día 1: preséntate y di tu meta. ¡Vamos con todo!$b$),
  ('challenge', 1, 'en', 'general', $b$The 21-day challenge has started! 🔥 Day 1: introduce yourself and share your goal. Let's go!$b$),
  ('challenge', 1, 'pt', 'general', $b$Começou o desafio de 21 dias! 🔥 Dia 1: se apresente e conte a sua meta. Bora com tudo!$b$),
  ('challenge', 2, 'es', 'question', $b$Día 2 del reto: sube tu foto de comida de hoy 📸 ¿Cómo van esos macros?$b$),
  ('challenge', 2, 'en', 'question', $b$Challenge day 2: share a photo of today's meal 📸 How are those macros looking?$b$),
  ('challenge', 2, 'pt', 'question', $b$Dia 2 do desafio: poste a foto da sua refeição de hoje 📸 Como estão esses macros?$b$),
  ('challenge', 3, 'es', 'question', $b$Día 3: ¿ya entrenaste? Comenta tu entreno de hoy 💪$b$),
  ('challenge', 3, 'en', 'question', $b$Day 3: have you trained yet? Comment your workout for today 💪$b$),
  ('challenge', 3, 'pt', 'question', $b$Dia 3: já treinou? Comente o seu treino de hoje 💪$b$),
  ('challenge', 4, 'es', 'tip', $b$Día 4: tip del reto — prepara tus comidas de mañana hoy y no improvisas.$b$),
  ('challenge', 4, 'en', 'tip', $b$Day 4: challenge tip — prep tomorrow's meals today so you don't have to improvise.$b$),
  ('challenge', 4, 'pt', 'tip', $b$Dia 4: dica do desafio — prepare hoje as refeições de amanhã e não precisa improvisar.$b$),
  ('challenge', 5, 'es', 'question', $b$Día 5: ¿quién lleva la racha perfecta? 🔥 Repórtate aquí.$b$),
  ('challenge', 5, 'en', 'question', $b$Day 5: who has a perfect streak so far? 🔥 Check in here.$b$),
  ('challenge', 5, 'pt', 'question', $b$Dia 5: quem está com a sequência perfeita? 🔥 Dá um sinal aqui.$b$),
  ('challenge', 7, 'es', 'question', $b$Día 7: ¡una semana! 🎉 Cuéntanos un cambio que ya notaste.$b$),
  ('challenge', 7, 'en', 'question', $b$Day 7: one week! 🎉 Tell us one change you've already noticed.$b$),
  ('challenge', 7, 'pt', 'question', $b$Dia 7: uma semana! 🎉 Conta pra gente uma mudança que você já notou.$b$),
  ('challenge', 14, 'es', 'question', $b$Día 14: mitad del camino superada. ¿Qué es lo que más te ha costado?$b$),
  ('challenge', 14, 'en', 'question', $b$Day 14: past the halfway mark. What has been the hardest part for you?$b$),
  ('challenge', 14, 'pt', 'question', $b$Dia 14: já passamos da metade. O que foi mais difícil pra você?$b$),
  ('challenge', 21, 'es', 'achievement', $b$Día 21: ¡LO LOGRAMOS! 🏆 Sube tu antes/después o tu mejor logro del reto.$b$),
  ('challenge', 21, 'en', 'achievement', $b$Day 21: WE DID IT! 🏆 Share your before/after or your best win of the challenge.$b$),
  ('challenge', 21, 'pt', 'achievement', $b$Dia 21: CONSEGUIMOS! 🏆 Poste seu antes e depois ou sua melhor conquista do desafio.$b$),
  ('welcome', 1, 'es', 'general', $b$¡Bienvenidos a la comunidad de Fitness Life! 💪 Aquí compartimos entrenos, comidas y progreso. Preséntate: ¿de dónde eres y cuál es tu meta?$b$),
  ('welcome', 1, 'en', 'general', $b$Welcome to the Fitness Life community! 💪 Here we share workouts, meals and progress. Introduce yourself: where are you from and what's your goal?$b$),
  ('welcome', 1, 'pt', 'general', $b$Bem-vindos à comunidade Fitness Life! 💪 Aqui compartilhamos treinos, refeições e progresso. Apresente-se: de onde você é e qual é a sua meta?$b$)

on conflict (series, position, lang) do update set kind = excluded.kind, body = excluded.body;

-- Posts one entry of the bank in its three languages.
create or replace function public.community_bot_publish(p_series text, p_position int, p_pinned boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  official uuid := (select official_id from community_bot_settings where id = 1);
  n int;
begin
  if official is null then return 0; end if;
  insert into community_posts (user_id, body, kind, lang, pinned)
    select official, b.body, b.kind, b.lang, p_pinned from community_bot_bank b
    where b.series = p_series and b.position = p_position
    order by case b.lang when 'pt' then 1 when 'en' then 2 else 3 end;
  get diagnostics n = row_count;
  return n;
end $$;

-- Run every 15 minutes by pg_cron: posts what is due (within 2 hours of
-- its time, in case a run was missed).
create or replace function public.community_bot_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  s community_bot_settings;
  local_now timestamp;
  h int;
  slot timestamp;
  total int;
begin
  select * into s from community_bot_settings where id = 1;
  if not found or not s.enabled or s.official_id is null then return; end if;
  local_now := now() at time zone s.tz;
  total := (select count(distinct position) from community_bot_bank where series = 'daily');
  foreach h in array s.hours loop
    slot := date_trunc('day', local_now) + make_interval(hours => h);
    if total > 0 and local_now >= slot and local_now < slot + interval '2 hours' then
      insert into community_bot_runs (slot) values ('daily ' || to_char(slot, 'YYYY-MM-DD HH24')) on conflict do nothing;
      if found then
        perform community_bot_publish('daily', ((s.next_daily - 1) % total) + 1);
        s.next_daily := ((s.next_daily - 1) % total) + 2;
        if s.next_daily > total then s.next_daily := 1; end if;
        update community_bot_settings set next_daily = s.next_daily where id = 1;
      end if;
    end if;
  end loop;
  -- The January challenge.
  slot := date_trunc('day', local_now) + make_interval(hours => s.challenge_hour);
  if extract(month from local_now) = 1 and local_now >= slot and local_now < slot + interval '2 hours'
     and exists (select 1 from community_bot_bank where series = 'challenge' and position = extract(day from local_now)::int) then
    insert into community_bot_runs (slot) values ('challenge ' || to_char(slot, 'YYYY-MM-DD')) on conflict do nothing;
    if found then
      perform community_bot_publish('challenge', extract(day from local_now)::int);
    end if;
  end if;
end $$;

-- Called by "Deploy backend" with the official account's id: its profile,
-- marked official, and the pinned welcome post (once).
create or replace function public.community_official_setup(p_id uuid, p_name text, p_avatar text) returns text
language plpgsql security definer set search_path = public as $$
begin
  insert into community_profiles (id, name, avatar_path, is_official, updated_at)
    values (p_id, p_name, p_avatar, true, now())
    on conflict (id) do update set name = excluded.name, avatar_path = excluded.avatar_path, is_official = true, updated_at = now();
  update community_bot_settings set official_id = p_id where id = 1;
  if not exists (select 1 from community_posts where user_id = p_id and pinned) then
    perform community_bot_publish('welcome', 1, true);
    return 'welcome posted';
  end if;
  return 'ready';
end $$;

revoke all on function public.community_bot_publish(text, int, boolean) from public, anon, authenticated;
revoke all on function public.community_bot_tick() from public, anon, authenticated;
revoke all on function public.community_official_setup(uuid, text, text) from public, anon, authenticated;

-- The schedule (pg_cron). Where pg_cron can't be turned on, the deploy
-- still goes on and says so.
do $$ begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('community-bot', '*/15 * * * *', 'select public.community_bot_tick()');
exception when others then
  raise warning 'community bot: pg_cron is not available (%): no automatic posts', sqlerrm;
end $$;
