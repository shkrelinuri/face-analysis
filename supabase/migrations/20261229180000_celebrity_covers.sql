-- A cover photo that may be published, for when the measured photos may not. The measurements never change.
alter table public.celebrities add column cover text check (cover ~ '^cover-[0-9]{10,16}\.jpg$');
alter table public.celebrities add column cover_credit text not null default '' check (char_length(cover_credit) <= 200);
alter table public.celebrities add column cover_source text not null default '' check (cover_source = '' or cover_source ~ '^https://' and char_length(cover_source) <= 400);
-- False once the two measured photos were taken off the site.
alter table public.celebrities add column measured_shown boolean not null default true;
alter table public.celebrities add constraint cover_has_credit check (cover is null or cover_credit <> '');
alter table public.celebrities add constraint something_to_show check (measured_shown or cover is not null);
grant update (cover, cover_credit, cover_source, measured_shown) on public.celebrities to authenticated;
create policy "Owners change celebrity covers" on public.celebrities for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
