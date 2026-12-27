-- Full reports. The numbers stay in scans; the two photos and the points go into a private bucket.
alter table public.scans add column asymmetry real check (asymmetry between 0 and 100);
alter table public.scans add column marks real check (marks between 0 and 1);
alter table public.scans add column stage smallint check (stage between 0 and 6);
alter table public.scans add column photos boolean not null default false;
grant insert (asymmetry, marks, stage, photos) on public.scans to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('reports', 'reports', false, 716800, array['image/jpeg', 'application/json']),
  ('celebrities', 'celebrities', true, 716800, array['image/jpeg']);

-- Files are kept as <person>/<scan>/<file>. Runs with the caller's own rights, so it counts only their files.
create function public.report_files() returns bigint
language sql stable security invoker set search_path = ''
as $$ select count(*) from storage.objects where bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text $$;
revoke all on function public.report_files() from public, anon;
grant execute on function public.report_files() to authenticated;

create policy "Read own report files" on storage.objects for select to authenticated
  using (bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own report files" on storage.objects for delete to authenticated
  using (bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Three files for each report, at most 60 reports, and only next to a saved scan of the same person.
create policy "Save own report files" on storage.objects for insert to authenticated with check (
  bucket_id = 'reports'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and storage.filename(name) in ('front.jpg', 'side.jpg', 'report.json')
  and exists (select 1 from public.scans where scans.id::text = (storage.foldername(name))[2] and scans.photos)
  and public.report_files() < 180
);

-- The people who run the site. Changed by hand in the SQL editor only.
create table public.owners (email text primary key);
alter table public.owners enable row level security;
revoke all on public.owners from anon, authenticated;

-- Google has checked the address. An address typed in some other way does not count.
create function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select auth.jwt()) -> 'app_metadata' -> 'providers' ? 'google', false)
  and exists (select 1 from public.owners where email = lower((select auth.jwt()) ->> 'email')) $$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

create table public.celebrities (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  known_for text not null default '' check (char_length(known_for) <= 160),
  reference text not null check (reference in ('male', 'female')),
  readings jsonb not null check (jsonb_typeof(readings) = 'object' and char_length(readings::text) < 8000),
  marks real check (marks between 0 and 1),
  stage smallint check (stage between 0 and 6),
  asymmetry real check (asymmetry between 0 and 100),
  -- Who took each photo and under which license, shown under it.
  front_credit text not null check (char_length(front_credit) between 1 and 200),
  side_credit text not null check (char_length(side_credit) between 1 and 200),
  source text not null default '' check (source = '' or source ~ '^https://' and char_length(source) <= 400)
);
alter table public.celebrities enable row level security;
revoke all on public.celebrities from anon, authenticated;
grant select on public.celebrities to anon, authenticated;
grant insert (name, known_for, reference, readings, marks, stage, asymmetry, front_credit, side_credit, source), delete on public.celebrities to authenticated;
create policy "Everyone reads celebrities" on public.celebrities for select to anon, authenticated using (true);
create policy "Owners add celebrities" on public.celebrities for insert to authenticated with check ((select public.is_owner()));
create policy "Owners delete celebrities" on public.celebrities for delete to authenticated using ((select public.is_owner()));
create policy "Owners add celebrity photos" on storage.objects for insert to authenticated with check (bucket_id = 'celebrities' and (select public.is_owner()));
create policy "Owners read celebrity photos" on storage.objects for select to authenticated using (bucket_id = 'celebrities' and (select public.is_owner()));
create policy "Owners delete celebrity photos" on storage.objects for delete to authenticated using (bucket_id = 'celebrities' and (select public.is_owner()));
