-- Settings the app reads at start, changeable without a new app version.
-- Readable by anyone (they are public); only the service role writes them.
--
-- premium_free_until: Premium free for everyone until this moment (ISO date
-- string), read by the app (src/lib/promo.ts) and by the nutrition-coach
-- function. null or a past date ends the promotion. Change it with:
--   update public.app_config set value = to_jsonb('2027-01-16T04:59:59Z'::text) where key = 'premium_free_until';
--   update public.app_config set value = 'null'::jsonb where key = 'premium_free_until';

create table if not exists public.app_config (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

drop policy if exists "app_config readable" on public.app_config;
create policy "app_config readable" on public.app_config for select to anon, authenticated using (true);

grant select on public.app_config to anon, authenticated;

-- January 15, 2027, 11:59 p.m. New York time. Inserted once: a later change
-- made on the server is kept on the next deploy.
insert into public.app_config (key, value)
values ('premium_free_until', to_jsonb('2027-01-16T04:59:59Z'::text))
on conflict (key) do nothing;
