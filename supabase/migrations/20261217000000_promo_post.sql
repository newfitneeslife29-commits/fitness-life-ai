-- The free Premium promotion in the community: the official account
-- ("Equipo Fitness Life") pins a post announcing it while it lasts, and
-- unpins it once it ends (the end is app_config's premium_free_until, so
-- moving that date moves this too). Checked by pg_cron every 15 minutes.
-- Idempotent: runs on every deploy.

alter table public.community_bot_bank drop constraint if exists community_bot_bank_series_check;
alter table public.community_bot_bank add constraint community_bot_bank_series_check
  check (series in ('daily', 'challenge', 'welcome', 'promo'));

insert into public.community_bot_bank (series, position, lang, kind, body) values
  ('promo', 1, 'es', 'general', $b$🔥 Premium gratis para todos hasta el 15 de enero, sin tarjeta y sin suscribirte. Ya tienes desbloqueado el entrenador IA, las calorías con una foto del plato, el plan de comidas de 7 días con lista de compras, el ayuno y los programas Premium. ¿Cuál vas a probar primero?$b$),
  ('promo', 1, 'en', 'general', $b$🔥 Premium is free for everyone until January 15, no card and no subscription. The AI trainer, calories from a photo of your plate, the 7-day meal plan with its shopping list, fasting and the Premium programs are all unlocked. Which one are you trying first?$b$),
  ('promo', 1, 'pt', 'general', $b$🔥 Premium grátis para todos até 15 de janeiro, sem cartão e sem assinatura. O treinador IA, as calorias com uma foto do prato, o plano de refeições de 7 dias com lista de compras, o jejum e os programas Premium já estão liberados. Qual você vai testar primeiro?$b$)
on conflict (series, position, lang) do update set kind = excluded.kind, body = excluded.body;

-- Whether the promotion is on now (the same rule as the app and the coach).
create or replace function public.premium_promo_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when jsonb_typeof(value) = 'string' then (value #>> '{}')::timestamptz > now() else false end
    from app_config where key = 'premium_free_until'
  ), false);
$$;
revoke all on function public.premium_promo_active() from public, anon, authenticated;

-- Pins the announcement once while the promotion is on; unpins it after.
create or replace function public.community_promo_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  official uuid := (select official_id from community_bot_settings where id = 1);
  ends text := (select value #>> '{}' from app_config where key = 'premium_free_until');
begin
  if official is null then return; end if;
  if premium_promo_active() then
    -- Once per promotion end date.
    insert into community_bot_runs (slot) values ('promo ' || ends) on conflict do nothing;
    if found then
      perform community_bot_publish('promo', 1, true);
    end if;
  else
    update community_posts p set pinned = false
      from community_bot_bank b
      where p.user_id = official and p.pinned and b.series = 'promo' and p.body = b.body;
  end if;
end $$;
revoke all on function public.community_promo_tick() from public, anon, authenticated;

do $$ begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('community-promo', '*/15 * * * *', 'select public.community_promo_tick()');
exception when others then
  raise warning 'community promo: pg_cron is not available (%): run select public.community_promo_tick() by hand', sqlerrm;
end $$;
