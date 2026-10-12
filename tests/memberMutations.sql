begin;
create temp table member_test_ids as select gen_random_uuid() p1, gen_random_uuid() p2,
(select owner_id from public.projects limit 1) u1,
(select id from public.profiles where id <> (select owner_id from public.projects limit 1) limit 1) u2;
grant select on member_test_ids to authenticated;
insert into public.projects(id,name,owner_id) select p1,'Member policy test 1',u1 from member_test_ids union all select p2,'Member policy test 2',u2 from member_test_ids;
insert into public.project_members(project_id,user_id,role)
select p1,u1,'owner' from member_test_ids union all select p1,u2,'editor' from member_test_ids
union all select p2,u2,'owner' from member_test_ids union all select p2,u1,'editor' from member_test_ids;
select set_config('request.jwt.claim.sub',u1::text,true) from member_test_ids;
set local role authenticated;
do $$ declare f record; n int;
begin
select * into f from member_test_ids;
update public.project_members set role='viewer' where project_id=f.p2 and user_id=f.u2;
get diagnostics n = row_count;
if n <> 0 then raise exception 'FAIL editor updated another project'; end if;
delete from public.project_members where project_id=f.p2 and user_id=f.u2;
get diagnostics n = row_count;
if n <> 0 then raise exception 'FAIL editor deleted another project owner'; end if;
delete from public.project_members where project_id=f.p1 and user_id=f.u1;
get diagnostics n = row_count;
if n <> 0 then raise exception 'FAIL self removal'; end if;
update public.project_members set role='viewer' where project_id=f.p1 and user_id=f.u2;
get diagnostics n = row_count;
if n <> 1 then raise exception 'FAIL owner role update'; end if;
with removed as (delete from public.project_members where project_id=f.p1 and user_id=f.u2 returning id) select count(*) into n from removed;
if n <> 1 then raise exception 'FAIL owner delete returning'; end if;
end $$;
reset role;
rollback;
select 'PASS: owner delete/update; editor denied; cross-project denied; self-removal denied; rolled back' as result;
