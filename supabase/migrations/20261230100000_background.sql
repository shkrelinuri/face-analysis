-- Optional. Someone can pick a background, which moves a few averages. It is sensitive, so it is only kept with the
-- person's own report, which nobody else can read, and it goes away with the report or the account.
alter table public.scans add column background text check (background in ('african', 'eastAsian', 'european', 'westAsian'));
grant insert (background), update (background) on public.scans to authenticated;
