-- The shared food catalog: it grows with use. The app searches its own table
-- first, then this catalog, then Open Food Facts and USDA FoodData Central;
-- each food someone picks from those two is saved here (the foods function
-- fetches it from the source, so the values are the source's), and people
-- add the foods and home dishes they don't find (shown to everyone once
-- the team approves them).
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.food_catalog (
  id text primary key check (id ~ '^(off|usda|user):[A-Za-z0-9-]{1,40}$'),
  source text not null check (source in ('off', 'usda', 'user')),
  barcode text unique check (barcode ~ '^[0-9]{8,14}$'),
  name text not null check (length(name) between 2 and 120),
  lang text not null default 'es' check (lang ~ '^[a-z]{2}$'),
  brand text not null default '' check (length(brand) <= 80),
  category text not null default 'other' check (category in ('meat', 'fish', 'eggsDairy', 'legumes', 'grains', 'fruit', 'veg', 'nuts', 'fats', 'dishes', 'other')),
  -- Per 100 g.
  kcal numeric(6, 1) not null check (kcal between 0 and 950),
  protein numeric(5, 1) not null check (protein between 0 and 100),
  carbs numeric(5, 1) not null check (carbs between 0 and 100),
  fat numeric(5, 1) not null check (fat between 0 and 100),
  fiber numeric(5, 1) not null default 0 check (fiber between 0 and 100),
  portion_grams numeric(6, 1) not null default 100 check (portion_grams between 1 and 2000),
  portion_label text not null default '' check (length(portion_label) <= 40),
  dish boolean not null default false, -- a home dish (a recipe), not a product
  status text not null default 'approved' check (status in ('approved', 'pending', 'rejected')),
  created_by uuid references auth.users (id) on delete set null,
  uses integer not null default 0,
  -- Name and brand without accents, in lower case: what the search looks in.
  search text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (protein + carbs + fat + fiber <= 105)
);
create index if not exists food_catalog_search on public.food_catalog using gin (search extensions.gin_trgm_ops);
create index if not exists food_catalog_pending on public.food_catalog (created_at) where status = 'pending';
create index if not exists food_catalog_mine on public.food_catalog (created_by, created_at desc);
alter table public.food_catalog enable row level security;

-- Everyone reads the approved foods; each person also sees their own.
drop policy if exists "food_catalog read" on public.food_catalog;
create policy "food_catalog read" on public.food_catalog for select
  using (status = 'approved' or created_by = auth.uid());

-- The same folding the app does: lower case, without accents.
create or replace function public.food_fold(p text)
returns text language sql immutable as $$
  select lower(translate(coalesce(p, ''),
    'ÁÀÂÄÃÅáàâäãåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÑñÇç',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCc'));
$$;

-- Search: names that contain the words first, the most used first, then
-- close spellings (a typo still finds it).
create or replace function public.food_search(p_query text, p_limit integer default 30)
returns setof public.food_catalog
language sql stable set search_path = public, extensions as $$
  with q as (select public.food_fold(trim(p_query)) as q)
  select f.* from public.food_catalog f, q
  where length(q.q) >= 2 and (f.status = 'approved' or f.created_by = auth.uid())
    and (f.search like '%' || q.q || '%' or (length(q.q) >= 4 and f.search % q.q))
  order by (f.search like q.q || '%') desc, (f.search like '%' || q.q || '%') desc, f.uses desc, length(f.name)
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;
grant execute on function public.food_search(text, integer) to anon, authenticated;

create or replace function public.food_by_barcode(p_code text)
returns setof public.food_catalog
language sql stable set search_path = public as $$
  select * from public.food_catalog where barcode = p_code and status = 'approved';
$$;
grant execute on function public.food_by_barcode(text) to anon, authenticated;

-- A food from the catalog was logged: it ranks higher in the search.
create or replace function public.food_used(p_id text)
returns void
language sql security definer set search_path = public as $$
  update public.food_catalog set uses = uses + 1 where id = p_id and status = 'approved';
$$;
revoke all on function public.food_used(text) from public, anon;
grant execute on function public.food_used(text) to authenticated;

-- A food or home dish someone adds: checked here (the values must add up),
-- waiting for the team's review; its author can use it meanwhile. Up to
-- 20 a day per person.
create or replace function public.food_create(
  p_name text, p_brand text, p_category text, p_kcal numeric, p_protein numeric, p_carbs numeric, p_fat numeric,
  p_fiber numeric, p_portion_grams numeric, p_portion_label text, p_dish boolean, p_lang text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  new_id text := 'user:' || gen_random_uuid();
  energy numeric := 4 * coalesce(p_protein, 0) + 4 * coalesce(p_carbs, 0) + 9 * coalesce(p_fat, 0);
begin
  if me is null then
    raise exception 'needs_session' using errcode = '42501';
  end if;
  if (select count(*) from food_catalog where created_by = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 120 then
    raise exception 'bad_name' using errcode = '22023';
  end if;
  -- Calories close to what the macros give (4/4/9 kcal per gram).
  if p_kcal is null or abs(p_kcal - energy) > greatest(40, p_kcal * 0.3) then
    raise exception 'bad_values' using errcode = '22023';
  end if;
  insert into food_catalog (id, source, name, lang, brand, category, kcal, protein, carbs, fat, fiber,
    portion_grams, portion_label, dish, status, created_by, search)
  values (new_id, 'user', trim(p_name), coalesce(nullif(p_lang, ''), 'es'), left(trim(coalesce(p_brand, '')), 80),
    coalesce(nullif(p_category, ''), 'other'), round(p_kcal, 1), round(p_protein, 1), round(p_carbs, 1), round(p_fat, 1),
    round(coalesce(p_fiber, 0), 1), round(coalesce(p_portion_grams, 100), 1), left(trim(coalesce(p_portion_label, '')), 40),
    coalesce(p_dish, false), 'pending', me, food_fold(trim(p_name) || ' ' || coalesce(p_brand, '')));
  return new_id;
end;
$$;
revoke all on function public.food_create(text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, boolean, text) from public, anon;
grant execute on function public.food_create(text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, boolean, text) to authenticated;

-- The team: what is waiting for review, and the decision.
create or replace function public.food_pending()
returns setof public.food_catalog
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return query select * from food_catalog where status = 'pending' order by created_at limit 200;
end;
$$;
revoke all on function public.food_pending() from public, anon;
grant execute on function public.food_pending() to authenticated;

create or replace function public.food_review(p_id text, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  update food_catalog set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now()
    where id = p_id and source = 'user';
end;
$$;
revoke all on function public.food_review(text, boolean) from public, anon;
grant execute on function public.food_review(text, boolean) to authenticated;
