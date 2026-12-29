-- The owner is one exact account, not an email address that someone could try to take over.
-- Run once for a new project: update public.owners set user_id = (select id from auth.users where email = owners.email);
alter table public.owners add column user_id uuid unique references auth.users (id) on delete set null;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select auth.uid()) = any (select user_id from public.owners), false) $$;

-- Skin is read in a new way that ignores hair, lines and shadows. The old values in "marks" are not used anymore.
-- Height, weight and body fat are optional.
alter table public.scans
  add column spots real check (spots between 0 and 1),
  add column height_cm real check (height_cm between 120 and 230),
  add column weight_kg real check (weight_kg between 30 and 250),
  add column body_fat real check (body_fat between 2 and 65);
grant insert (spots, height_cm, weight_kg, body_fat), update (spots, height_cm, weight_kg, body_fat) on public.scans to authenticated;
alter table public.celebrities
  add column spots real check (spots between 0 and 1),
  add column height_cm real check (height_cm between 120 and 230),
  add column weight_kg real check (weight_kg between 30 and 250),
  add column body_fat real check (body_fat between 2 and 65);
grant insert (spots, height_cm, weight_kg, body_fat) on public.celebrities to authenticated;
-- The owner can measure someone again and keep the page. Row level security still only lets the owner through.
grant update (name, known_for, reference, readings, stage, asymmetry, spots, height_cm, weight_kg, body_fat) on public.celebrities to authenticated;

-- Celebrities that visitors send in. Only the "send-celebrity" function writes here. Nothing in it is public:
-- only the owner reads it, and approving makes a new row in "celebrities".
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  known_for text not null default '' check (char_length(known_for) <= 160),
  reference text not null check (reference in ('male', 'female')),
  readings jsonb not null check (jsonb_typeof(readings) = 'object' and char_length(readings::text) < 8000),
  spots real check (spots between 0 and 1),
  stage smallint check (stage between 0 and 6),
  asymmetry real check (asymmetry between 0 and 100),
  height_cm real check (height_cm between 120 and 230),
  weight_kg real check (weight_kg between 30 and 250),
  body_fat real check (body_fat between 2 and 65),
  has_cover boolean not null default false,
  cover_credit text not null default '' check (char_length(cover_credit) <= 200),
  cover_source text not null default '' check (cover_source = '' or cover_source ~ '^https://' and char_length(cover_source) <= 400),
  -- A one-way mark of the sender's network, only used to stop floods. It is deleted with the row.
  sender text not null default ''
);
create index submissions_sender on public.submissions (sender, created_at);
alter table public.submissions enable row level security;
revoke all on public.submissions from anon, authenticated;
grant select (id, created_at, name, known_for, reference, readings, spots, stage, asymmetry, height_cm, weight_kg, body_fat, has_cover, cover_credit, cover_source), delete on public.submissions to authenticated;
grant select, insert, delete on public.submissions to service_role;
create policy "Owner reads submissions" on public.submissions for select to authenticated using ((select public.is_owner()));
create policy "Owner deletes submissions" on public.submissions for delete to authenticated using ((select public.is_owner()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('submissions', 'submissions', false, 716800, array['image/jpeg', 'application/json']);
create policy "Owner reads submitted files" on storage.objects for select to authenticated using (bucket_id = 'submissions' and (select public.is_owner()));
create policy "Owner deletes submitted files" on storage.objects for delete to authenticated using (bucket_id = 'submissions' and (select public.is_owner()));
