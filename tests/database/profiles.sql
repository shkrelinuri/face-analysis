-- Run after reports.sql. Everyone has one profile of their own, and only changes their own reports.
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into scans (reference, overall, harmony, groups, readings) values ('male', 50, 50, '{}', '{}') returning id as mine \gset
select expect('a profile is made', try(format($$insert into profiles (name, picture) values ('Ann', %L)$$, :'mine')), '1');
select expect('one profile for each person', try($$insert into profiles (name) values ('Two')$$), 'refused');
select expect('own profile is changed', try($$update profiles set keep = 'ask', reference = 'female'$$), '1');
select expect('no unknown choices', try($$update profiles set keep = 'everything'$$), 'refused');
select expect('own report is renamed', try(format($$update scans set label = 'Before' where id = %L$$, :'mine')), '1');
select expect('own report is updated', try(format($$update scans set overall = 61, readings = '{"a": 1}' where id = %L$$, :'mine')), '1');
select expect('the date stays', try($$update scans set created_at = now()$$), 'refused');
select expect('a report cannot be given away', try($$update scans set user_id = '00000000-0000-0000-0000-00000000000b'$$), 'refused');
select expect('photos cannot be claimed later', try('update scans set photos = true'), 'refused');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect('other profiles are private', (select count(*)::text from profiles), '0');
select expect('other profiles cannot be changed', try($$update profiles set name = 'x'$$), '0');
select expect('no profile for someone else', try($$insert into profiles (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'x')$$), 'refused');
select expect('other reports cannot be changed', try(format($$update scans set label = 'x' where id = %L$$, :'mine')), '0');
select expect('other reports are no picture', try(format($$insert into profiles (picture) values (%L)$$, :'mine')), 'refused');
set test.uid = '00000000-0000-0000-0000-00000000000a';
delete from scans where id = :'mine';
select expect('the profile stays without its picture', (select coalesce(picture::text, 'none') from profiles), 'none');
reset role; set role anon; set test.uid = '';
select expect('visitors see no profiles', try('select * from profiles'), 'refused');
reset role;
