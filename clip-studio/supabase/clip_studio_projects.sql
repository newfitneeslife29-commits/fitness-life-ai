-- Optional cloud backup of AI Clip Studio projects (edit data only, no media files).
-- Run once in the Supabase SQL editor of the project set in VITE_SUPABASE_URL.
create table if not exists public.clip_studio_projects (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists clip_studio_projects_user on public.clip_studio_projects (user_id, updated_at desc);
alter table public.clip_studio_projects enable row level security;
create policy "own projects: select" on public.clip_studio_projects for select using (auth.uid() = user_id);
create policy "own projects: insert" on public.clip_studio_projects for insert with check (auth.uid() = user_id);
create policy "own projects: update" on public.clip_studio_projects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own projects: delete" on public.clip_studio_projects for delete using (auth.uid() = user_id);
