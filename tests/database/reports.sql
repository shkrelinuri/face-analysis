-- Run after access.sql. Saved photos stay private, and only owners can change the celebrities.
reset role; create or replace function public.payments_on() returns boolean language sql immutable set search_path = '' as $$ select false $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into public.owners values ('owner@example.com', '00000000-0000-0000-0000-00000000000c');
\set a '00000000-0000-0000-0000-00000000000a'
create function public.file(path text) returns text language sql as $$ select public.try(format('insert into storage.objects (bucket_id, name) values (%L, %L)', split_part(path, ':', 1), split_part(path, ':', 2))) $$;

set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into scans (reference, overall, harmony, groups, readings, photos) values ('male', 60, 60, '{}', '{}', true) returning id as scan \gset
select expect('a background is optional', (select (background is null)::text from scans where id = :'scan'), 'true');
select expect('a person can pick one', try(format($$update scans set background = 'european' where id = %L$$, :'scan')), '1');
select expect('a made-up background is refused', try(format($$update scans set background = 'x' where id = %L$$, :'scan')), 'refused');
insert into scans (reference, overall, harmony, groups, readings) values ('male', 60, 60, '{}', '{}') returning id as plain \gset
select expect('own report photo is saved', file('reports:' || :'a' || '/' || :'scan' || '/front.jpg'), '1');
select expect('no photo next to a numbers-only result', file('reports:' || :'a' || '/' || :'plain' || '/front.jpg'), 'refused');
select expect('no photo without a result', file('reports:' || :'a' || '/' || gen_random_uuid() || '/front.jpg'), 'refused');
select expect('no other file names', file('reports:' || :'a' || '/' || :'scan' || '/virus.jpg'), 'refused');
select expect('no photo in someone else''s folder', file('reports:00000000-0000-0000-0000-00000000000b/' || :'scan' || '/front.jpg'), 'refused');
select expect('nobody makes themselves an owner', try($$insert into owners values ('me@example.com', auth.uid())$$), 'refused');
select expect('the owner list is private', try('select * from owners'), 'refused');
\set star '$$insert into celebrities (name, reference, readings, front_credit, side_credit) values (''A'', ''male'', ''{}'', ''x'', ''y'')$$'
select expect('people cannot add celebrities', try(:star), 'refused');
select expect('people cannot add celebrity photos', file('celebrities:x/front.jpg'), 'refused');

set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect('other people see no background', (select count(background)::text from scans), '0');
select expect('other people see no photos', (select count(*)::text from storage.objects), '0');
select expect('other people cannot delete photos', try('delete from storage.objects'), '0');
select expect('other people cannot use this result', file('reports:00000000-0000-0000-0000-00000000000b/' || :'scan' || '/side.jpg'), 'refused');
set test.jwt = '{"email": "owner@example.com", "app_metadata": {"providers": ["google"], "role": "admin"}, "role": "service_role"}';
select expect('the owner''s address in the login of another account is refused', try(:star), 'refused');
select expect('nobody becomes an owner by changing the list', try($$update owners set user_id = auth.uid()$$), 'refused');
set test.jwt = ''; set test.uid = '00000000-0000-0000-0000-00000000000c';
select expect('an owner can add a celebrity', try(:star), '1');
select expect('an owner can add the photo', file('celebrities:x/front.jpg'), '1');
select expect('an owner still sees no private photos', (select count(*)::text from storage.objects where bucket_id = 'reports'), '0');
\set new '$$update celebrities set cover = ''cover-1798560000000.jpg'', cover_credit = ''z'', cover_source = ''https://example.com'', measured_shown = false$$'
select expect('an owner can change the cover', try(:new), '1');
select expect('a cover needs a credit', try($$update celebrities set cover_credit = ''$$), 'refused');
select expect('something always stays to show', try($$update celebrities set cover = null$$), 'refused');
select expect('an owner can measure someone again', try($$update celebrities set readings = '{"a": 1}'$$), '1');
select expect('the id of a celebrity stays', try('update celebrities set id = gen_random_uuid()'), 'refused');
select expect('shown photos need credits', try($$insert into celebrities (name, reference, readings) values ('B', 'male', '{}')$$), 'refused');
select expect('hidden photos need no credits', try($$insert into celebrities (name, reference, readings, cover, cover_credit, measured_shown) values ('B', 'male', '{}', 'cover-1798560000001.jpg', 'z', false)$$), '1');
select expect('nothing to show is refused', try($$insert into celebrities (name, reference, readings, measured_shown) values ('C', 'male', '{}', false)$$), 'refused');
select expect('remove it again', try($$delete from celebrities where name = 'B'$$), '1');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect('people cannot change measurements', try($$update celebrities set readings = '{"a": 2}'$$), '0');
select expect('people cannot change covers', try(:new), '0');
reset role; set test.jwt = ''; set role anon; set test.uid = '';
select expect('visitors can read celebrities', (select count(*)::text from celebrities), '1');
select expect('visitors cannot change celebrities', try('delete from celebrities'), 'refused');
select expect('visitors cannot change covers', try(:new), 'refused');
select expect('visitors see no files in the list', (select count(*)::text from storage.objects), '0');
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect('people can delete their own photos', try('delete from storage.objects'), '1');
reset role;
