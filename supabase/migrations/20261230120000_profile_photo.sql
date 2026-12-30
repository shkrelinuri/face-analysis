-- A profile picture of someone's own, next to the front photos of their reports. It is kept as <person>/avatar/<name>.jpg
-- in the same private place, so only that person can open it and it goes away with the account.
alter table public.profiles add column photo uuid;

-- Runs with the caller's own rights, so it counts only their files.
create function public.avatar_files() returns bigint
language sql stable security invoker set search_path = ''
as $$ select count(*) from storage.objects where bucket_id = 'reports' and name like (select auth.uid())::text || '/avatar/%' $$;
revoke all on function public.avatar_files() from public, anon;
grant execute on function public.avatar_files() to authenticated;

-- The new one is saved before the old one goes, so a few can be there at once.
create policy "Save own profile photo" on storage.objects for insert to authenticated with check (
  bucket_id = 'reports'
  and name ~ ('^' || (select auth.uid())::text || '/avatar/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$')
  and public.avatar_files() < 4
);
