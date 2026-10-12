-- Run with administrator SQL access after 017. All changes roll back.
begin;
create temp table invite_test_ids as select gen_random_uuid() project,
  (select owner_id from public.projects limit 1) owner,
  (select id from public.profiles where id <> (select owner_id from public.projects limit 1) limit 1) guest;
do $$ begin
  if exists(select 1 from invite_test_ids where owner is null or guest is null) then
    raise exception 'This test requires two existing users';
  end if;
  if has_function_privilege('anon','public.invite_member(uuid,text,text)','execute') then
    raise exception 'FAIL anonymous execute';
  end if;
end $$;
insert into public.projects(id,name,owner_id) select project,'Invite rollback test',owner from invite_test_ids;
insert into public.project_members(project_id,user_id,role) select project,owner,'owner' from invite_test_ids;
grant select on invite_test_ids to authenticated;
select set_config('request.jwt.claim.sub',guest::text,true) from invite_test_ids;
select set_config('request.jwt.claim.email',u.email,true) from auth.users u join invite_test_ids f on u.id=f.guest;
set local role authenticated;
do $$ declare f record; denied boolean := false;
begin
  select * into f from invite_test_ids;
  begin perform public.invite_member(f.project,auth.email(),'owner');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL self-granted owner'; end if;
end $$;
reset role;
insert into public.pending_invites(project_id,email,role,invited_by)
select f.project,lower(u.email),'vendor',f.owner from invite_test_ids f join auth.users u on u.id=f.guest;
set local role authenticated;
do $$ declare f record; denied boolean := false; result jsonb;
begin
  select * into f from invite_test_ids;
  begin perform public.invite_member(f.project,auth.email(),'owner');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL reservation role escalation'; end if;
  result := public.invite_member(f.project,auth.email(),'vendor');
  if result->>'success' is distinct from 'true' then raise exception 'FAIL accept reservation: %', result; end if;
  if exists(select 1 from public.pending_invites where project_id=f.project) then raise exception 'FAIL consumed reservation remains'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from invite_test_ids;
set local role authenticated;
do $$ declare f record; result jsonb;
begin
  select * into f from invite_test_ids;
  result := public.invite_member(f.project,auth.email(),'vendor');
  if result->>'error' is distinct from 'Already a member' then raise exception 'FAIL duplicate: %',result; end if;
  result := public.invite_member(f.project,gen_random_uuid()::text || '@example.invalid','vendor');
  if result->>'error' is distinct from 'User not found' then raise exception 'FAIL unknown user: %',result; end if;
end $$;
reset role;
rollback;
select 'PASS invite authorization, reservation acceptance, role escalation, duplicate, unknown user; rolled back' as result;
