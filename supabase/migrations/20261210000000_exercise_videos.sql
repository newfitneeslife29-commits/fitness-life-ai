-- Trainers' demo videos for exercises. An approved trainer (Ajustes → online
-- trainer, approved by the team) uploads one video per exercise; it shows on
-- that exercise's page, next to the photos, with the trainer's name.
-- Trainers are reviewed before they're approved, so their videos go live at
-- once; the team can hide one (exercise_videos.hidden in the Table Editor,
-- or from the app) and each trainer can replace or remove their own.
-- Idempotent: runs on every deploy.
create table if not exists public.exercise_videos (
  id uuid primary key default gen_random_uuid(),
  exercise_id text not null check (char_length(exercise_id) between 1 and 120),
  trainer_id uuid not null default auth.uid() references public.community_profiles (id) on delete cascade,
  video_path text not null check (char_length(video_path) <= 200),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exercise_id, trainer_id)
);
create index if not exists exercise_videos_exercise on public.exercise_videos (exercise_id, updated_at desc);
alter table public.exercise_videos enable row level security;

create or replace function public.is_approved_trainer()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trainer_applications where user_id = auth.uid() and status = 'approved');
$$;
revoke all on function public.is_approved_trainer() from public, anon;
grant execute on function public.is_approved_trainer() to authenticated;

-- Trainers see and manage their own rows; everyone else reads through
-- exercise_videos_for() below (it adds the trainer's name).
drop policy if exists "exercise_videos_read_own" on public.exercise_videos;
create policy "exercise_videos_read_own" on public.exercise_videos for select to authenticated
  using (trainer_id = auth.uid() or public.is_app_admin());
drop policy if exists "exercise_videos_insert" on public.exercise_videos;
create policy "exercise_videos_insert" on public.exercise_videos for insert to authenticated
  with check (trainer_id = auth.uid() and public.is_approved_trainer() and hidden = false);
drop policy if exists "exercise_videos_update" on public.exercise_videos;
create policy "exercise_videos_update" on public.exercise_videos for update to authenticated
  using (trainer_id = auth.uid() or public.is_app_admin())
  with check ((trainer_id = auth.uid() and public.is_approved_trainer()) or public.is_app_admin());
drop policy if exists "exercise_videos_delete" on public.exercise_videos;
create policy "exercise_videos_delete" on public.exercise_videos for delete to authenticated
  using (trainer_id = auth.uid() or public.is_app_admin());

-- A trainer can't unhide a video the team hid by replacing it.
create or replace function public.exercise_video_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and old.hidden and not public.is_app_admin() then
    new.hidden := true;
  end if;
  return new;
end;
$$;
drop trigger if exists exercise_video_stamp on public.exercise_videos;
create trigger exercise_video_stamp before insert or update on public.exercise_videos
  for each row execute function public.exercise_video_stamp();

-- The videos of an exercise, newest first, from trainers who are still approved.
create or replace function public.exercise_videos_for(p_exercise text)
returns table (id uuid, trainer_id uuid, video_path text, name text, specialty text, avatar_path text, avatar_updated timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select v.id, v.trainer_id, v.video_path, a.name, a.specialty, p.avatar_path, p.updated_at, v.updated_at
  from exercise_videos v
  join trainer_applications a on a.user_id = v.trainer_id and a.status = 'approved'
  left join community_profiles p on p.id = v.trainer_id
  where v.exercise_id = p_exercise and not v.hidden
  order by v.updated_at desc
  limit 10;
$$;
grant execute on function public.exercise_videos_for(text) to anon, authenticated;

-- The files: a public bucket, one folder per trainer, up to 100 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-videos', 'exercise-videos', true, 104857600, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "exercise_videos_files_insert" on storage.objects;
create policy "exercise_videos_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'exercise-videos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_approved_trainer());
drop policy if exists "exercise_videos_files_delete" on storage.objects;
create policy "exercise_videos_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'exercise-videos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_app_admin()));
drop policy if exists "exercise_videos_files_read_own" on storage.objects;
create policy "exercise_videos_files_read_own" on storage.objects for select to authenticated
  using (bucket_id = 'exercise-videos' and (storage.foldername(name))[1] = auth.uid()::text);
