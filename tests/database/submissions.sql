-- Run after profiles.sql. What visitors send in is only seen by the owner, and only the server function writes it.
reset role; set role service_role;
\set new '$$insert into submissions (name, reference, readings, sender) values (''A'', ''male'', ''{}'', ''x'')$$'
select expect('the server saves a submission', try(:new), '1');
insert into storage.objects (bucket_id, name) values ('submissions', 'x/front.jpg');
reset role; set role anon; set test.uid = '';
select expect('visitors cannot write directly', try(:new), 'refused');
select expect('visitors cannot read submissions', try('select id from submissions'), 'refused');
select expect('visitors cannot upload', file('submissions:y/front.jpg'), 'refused');
select expect('visitors see no submitted photos', (select count(*)::text from storage.objects), '0');
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect('signed-in people cannot write directly', try(:new), 'refused');
select expect('signed-in people see no submissions', (select count(id)::text from submissions), '0');
select expect('signed-in people cannot delete them', try('delete from submissions where name = ''A'''), '0');
select expect('signed-in people see no submitted photos', (select count(*)::text from storage.objects where bucket_id = 'submissions'), '0');
select expect('signed-in people cannot upload', file('submissions:y/front.jpg'), 'refused');
select expect('signed-in people cannot publish', try($$insert into celebrities (name, reference, readings, cover, cover_credit, measured_shown) values ('A', 'male', '{}', 'cover-1798560000001.jpg', 'z', false)$$), 'refused');
set test.uid = '00000000-0000-0000-0000-00000000000c';
select expect('the owner sees them', (select count(id)::text from submissions), '1');
select expect('the owner does not need the sender', try('select sender from submissions'), 'refused');
select expect('the owner sees the photos', (select count(*)::text from storage.objects where bucket_id = 'submissions'), '1');
select expect('the owner rejects one', try('delete from submissions where name = ''A'''), '1');
reset role;
select expect('a wrong height is refused', try($$insert into submissions (name, reference, readings, height_cm) values ('A', 'male', '{}', 20)$$), 'refused');
