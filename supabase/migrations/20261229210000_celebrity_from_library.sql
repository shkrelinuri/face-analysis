-- A celebrity can be added with a free cover photo right away. Then the measured photos are never uploaded, so they need no credit.
alter table public.celebrities drop constraint celebrities_front_credit_check, drop constraint celebrities_side_credit_check;
alter table public.celebrities alter column front_credit set default '', alter column side_credit set default '';
alter table public.celebrities add constraint credits_fit check (char_length(front_credit) <= 200 and char_length(side_credit) <= 200);
alter table public.celebrities add constraint shown_photos_have_credit check (not measured_shown or (front_credit <> '' and side_credit <> ''));
grant insert (cover, cover_credit, cover_source, measured_shown) on public.celebrities to authenticated;
