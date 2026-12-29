-- What people choose on their profile. Reports are saved by themselves, so a report can be renamed and updated too.
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  -- The saved report whose front photo is the profile picture.
  picture uuid references public.scans (id) on delete set null,
  reference text not null default 'male' check (reference in ('male', 'female')),
  -- What happens with a finished report: saved with photos, saved as numbers only, or only when the person asks.
  keep text not null default 'photos' check (keep in ('photos', 'numbers', 'ask'))
);
create index profiles_picture on public.profiles (picture);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

create policy "Read own profile" on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy "Add own profile" on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and (picture is null or exists (select 1 from public.scans where scans.id = picture and scans.user_id = (select auth.uid()))));
create policy "Change own profile" on public.profiles for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (picture is null or exists (select 1 from public.scans where scans.id = picture and scans.user_id = (select auth.uid()))));

-- After moving a point, the saved report is updated instead of saved a second time. Its date, owner and photos stay.
grant update (label, reference, overall, harmony, groups, readings, marks, stage, asymmetry) on public.scans to authenticated;
create policy "Change own scans" on public.scans for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
