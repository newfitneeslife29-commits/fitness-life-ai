-- Gift codes: a card in each order of the Fitness Life Edition store carries
-- a code for a month of Premium. The team makes them from the app (admins
-- only); the referral function checks a code and grants the month through
-- RevenueCat (a promotional entitlement, on every platform of the account).
create table if not exists public.gift_codes (
  code text primary key check (code ~ '^[A-Z2-9]{8}$'),
  duration text not null default 'monthly' check (duration in ('weekly', 'monthly', 'two_month', 'three_month')),
  max_uses integer not null default 1 check (max_uses between 1 and 100000),
  uses integer not null default 0,
  expires_at timestamptz,
  note text not null default '' check (length(note) <= 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gift_codes_created on public.gift_codes (created_at desc);
alter table public.gift_codes enable row level security;

-- Who used each code (a code once per account). Functions only.
create table if not exists public.gift_redemptions (
  code text not null references public.gift_codes (code) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (code, user_id)
);
alter table public.gift_redemptions enable row level security;

-- Admins: make `p_count` new single-use codes (with a note, e.g. "January
-- orders"); returns them.
create or replace function public.gift_create(p_count integer, p_note text default '', p_duration text default 'monthly')
returns table (code text)
language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  made integer := 0;
begin
  if not public.is_app_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > 500 then
    raise exception 'bad_count' using errcode = '22023';
  end if;
  while made < p_count loop
    candidate := '';
    for i in 1..8 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      insert into gift_codes (code, duration, note, created_by) values (candidate, coalesce(p_duration, 'monthly'), left(coalesce(p_note, ''), 80), auth.uid());
      made := made + 1;
      code := candidate;
      return next;
    exception when unique_violation then
      -- Taken: another one.
    end;
  end loop;
end;
$$;
revoke all on function public.gift_create(integer, text, text) from public, anon;
grant execute on function public.gift_create(integer, text, text) to authenticated;

-- Admins: the latest codes and whether they were used.
create or replace function public.gift_list()
returns table (code text, duration text, uses integer, max_uses integer, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return query select g.code, g.duration, g.uses, g.max_uses, g.note, g.created_at
    from gift_codes g order by g.created_at desc, g.code limit 2000;
end;
$$;
revoke all on function public.gift_list() from public, anon;
grant execute on function public.gift_list() to authenticated;

-- The referral function (service role): take one use of a code for a
-- person. Returns the duration, or an error: invalid_code · used_code ·
-- already_redeemed.
create or replace function public.gift_claim(p_code text, p_user uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  g gift_codes%rowtype;
begin
  select * into g from gift_codes where gift_codes.code = p_code for update;
  if not found or (g.expires_at is not null and g.expires_at < now()) then
    raise exception 'invalid_code' using errcode = 'P0001';
  end if;
  if exists (select 1 from gift_redemptions r where r.code = p_code and r.user_id = p_user) then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;
  if g.uses >= g.max_uses then
    raise exception 'used_code' using errcode = 'P0001';
  end if;
  insert into gift_redemptions (code, user_id) values (p_code, p_user);
  update gift_codes set uses = uses + 1 where gift_codes.code = p_code;
  return g.duration;
end;
$$;
revoke all on function public.gift_claim(text, uuid) from public, anon, authenticated;

-- Undo a claim when the month could not be granted (the code can be used again).
create or replace function public.gift_unclaim(p_code text, p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from gift_redemptions where code = p_code and user_id = p_user;
  if found then
    update gift_codes set uses = greatest(uses - 1, 0) where code = p_code;
  end if;
end;
$$;
revoke all on function public.gift_unclaim(text, uuid) from public, anon, authenticated;
