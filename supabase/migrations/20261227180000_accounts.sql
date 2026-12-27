-- Purchases are written by the payment webhook only. People can read their own.
create table public.purchases (
  order_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('paid', 'refunded')),
  amount integer not null default 0,
  currency text not null default 'usd',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchases_user on public.purchases (user_id);

-- A saved result holds numbers only. Photos and face points are never sent here.
create table public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  label text not null default '' check (char_length(label) <= 60),
  reference text not null check (reference in ('male', 'female')),
  overall smallint not null check (overall between 0 and 100),
  harmony smallint not null check (harmony between 0 and 100),
  skin smallint check (skin between 0 and 100),
  hair smallint check (hair between 0 and 100),
  groups jsonb not null check (jsonb_typeof(groups) = 'object' and char_length(groups::text) < 1000),
  readings jsonb not null check (jsonb_typeof(readings) = 'object' and char_length(readings::text) < 8000)
);
create index scans_user on public.scans (user_id, created_at desc);

alter table public.purchases enable row level security;
alter table public.scans enable row level security;

-- Runs with the caller's own rights, so it only ever sees their own purchases.
create function public.has_pass() returns boolean
language sql stable security invoker set search_path = ''
as $$ select exists (select 1 from public.purchases where user_id = (select auth.uid()) and status = 'paid') $$;

-- Saving is free for everyone who signed in until payments start. A later migration turns this to true.
create function public.payments_on() returns boolean
language sql immutable security invoker set search_path = ''
as $$ select false $$;

create function public.scan_count() returns bigint
language sql stable security invoker set search_path = ''
as $$ select count(*) from public.scans where user_id = (select auth.uid()) $$;

create policy "Read own purchases" on public.purchases for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own scans" on public.scans for select to authenticated using (user_id = (select auth.uid()));
create policy "Delete own scans" on public.scans for delete to authenticated using (user_id = (select auth.uid()));
create policy "Save own scans" on public.scans for insert to authenticated
  with check (user_id = (select auth.uid()) and (not public.payments_on() or public.has_pass()) and public.scan_count() < 500);

revoke all on public.purchases, public.scans from anon, authenticated;
revoke all on function public.has_pass(), public.payments_on(), public.scan_count() from public, anon;
grant select on public.purchases to authenticated;
grant select, delete on public.scans to authenticated;
grant insert (label, reference, overall, harmony, skin, hair, groups, readings) on public.scans to authenticated;
grant execute on function public.has_pass(), public.payments_on(), public.scan_count() to authenticated;
grant select, insert, update on public.purchases to service_role;
