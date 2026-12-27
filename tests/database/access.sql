-- Run after setup.sql and the migration. Stops at the first rule that does not hold.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create function public.try(statement text) returns text language plpgsql as $$
declare changed int; begin execute statement; get diagnostics changed = row_count; return changed::text; exception when others then return 'refused'; end $$;
create function public.expect(name text, got text, wanted text) returns void language plpgsql as $$
begin if got is distinct from wanted then raise exception '%: got %, wanted %', name, got, wanted; end if; raise notice 'ok  %', name; end $$;
\set add '$$insert into scans (reference, overall, harmony, groups, readings) values (''male'', 80, 80, ''{}'', ''{}'')$$'

set role anon;
select expect('visitors cannot read scans', try('select * from scans'), 'refused');
select expect('visitors cannot read purchases', try('select * from purchases'), 'refused');
reset role;

set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect('saving is free before payments start', try(:add), '1');
select expect('people can delete it again', try('delete from scans'), '1');
reset role; create or replace function public.payments_on() returns boolean language sql immutable set search_path = '' as $$ select true $$; set role authenticated;
select expect('no saving without a pass', try(:add), 'refused');
select expect('nobody can give themselves a pass', try($$insert into purchases (order_id, user_id, status) values ('x', '00000000-0000-0000-0000-00000000000a', 'paid')$$), 'refused');
reset role;

set role service_role;
select expect('the payment function can add a purchase', try($$insert into purchases (order_id, user_id, status) values ('o1', '00000000-0000-0000-0000-00000000000a', 'paid')$$), '1');
reset role;

set role authenticated;
select expect('saving works with a pass', try(:add), '1');
select expect('nobody can edit their own purchase', try($$update purchases set status = 'paid'$$), 'refused');
select expect('nobody can save for someone else', try($$insert into scans (user_id, reference, overall, harmony, groups, readings) values ('00000000-0000-0000-0000-00000000000b', 'male', 80, 80, '{}', '{}')$$), 'refused');
select expect('scores over 100 are refused', try($$insert into scans (reference, overall, harmony, groups, readings) values ('male', 101, 80, '{}', '{}')$$), 'refused');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect('other people see no scans', (select count(*)::text from scans), '0');
select expect('other people see no purchases', (select count(*)::text from purchases), '0');
select expect('other people cannot delete scans', try('delete from scans'), '0');
select expect('someone else''s pass does not count', try(:add), 'refused');
reset role; update purchases set status = 'refunded';
set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect('a refund ends saving', try(:add), 'refused');
select expect('old scans stay readable after a refund', (select count(*)::text from scans), '1');
select expect('people can delete their own scans', try('delete from scans'), '1');
reset role; delete from auth.users;
select expect('deleting an account deletes its purchases', (select count(*)::text from purchases), '0');
