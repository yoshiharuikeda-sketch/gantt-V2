-- Run after migration 023. All fixtures and writes are rolled back.
begin;
create temp table phase_test_ids as select
  gen_random_uuid() as project, gen_random_uuid() as root,
  gen_random_uuid() as child, gen_random_uuid() as outside,
  (select owner_id from public.projects limit 1) as owner,
  (select id from public.profiles where id <> (select owner_id from public.projects limit 1) limit 1) as vendor;
grant select on phase_test_ids to authenticated;
insert into public.projects(id,name,owner_id) select project,'Phase responsibility rollback test',owner from phase_test_ids;
insert into public.project_members(project_id,user_id,role)
select project,owner,'owner' from phase_test_ids union all select project,vendor,'vendor' from phase_test_ids;
insert into public.tasks(id,project_id,name,assignee_id)
select root,project,'Phase',vendor from phase_test_ids;
insert into public.tasks(id,project_id,name,parent_task_id)
select child,project,'Child',root from phase_test_ids;
insert into public.tasks(id,project_id,name) select outside,project,'Outside' from phase_test_ids;
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
select public.create_vendor_update_request(project,'担当範囲の検証',array[vendor]) from phase_test_ids;
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ declare f record; n integer; caught boolean; new_child uuid;
begin
  select * into f from phase_test_ids;
  if (select count(*) from public.tasks where project_id=f.project) <> 2 then raise exception 'FAIL scope visibility'; end if;
  update public.tasks set name='Edited' where id=f.child;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL edit child'; end if;
  delete from public.tasks where id=f.root;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL root deletion allowed'; end if;
  caught := false;
  begin
    update public.tasks set assignee_id=f.vendor where id=f.child;
  exception when insufficient_privilege then caught := true; end;
  if not caught then raise exception 'FAIL self assignment allowed'; end if;
  caught := false;
  begin
    insert into public.tasks(project_id,parent_task_id,name) values(f.project,f.outside,'Forbidden');
  exception when insufficient_privilege then caught := true; end;
  if not caught then raise exception 'FAIL outside insert allowed'; end if;
  delete from public.tasks where id=f.child;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL child deletion'; end if;
  insert into public.tasks(project_id,parent_task_id,name) values(f.project,f.root,'Recreated') returning id into new_child;
  if new_child is null then raise exception 'FAIL recreate last child'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
do $$ declare f record; caught boolean := false;
begin
  select * into f from phase_test_ids;
  update public.tasks set assignee_id=f.vendor where id=f.outside;
  if not exists(select 1 from public.tasks where id=f.outside and assignee_id=f.vendor) then
    raise exception 'FAIL assigning a leaf';
  end if;
  update public.tasks set parent_task_id=f.root where id=f.outside;
  update public.tasks set parent_task_id=null where id=f.outside;
  if not exists(select 1 from public.tasks where id=f.outside and assignee_id=f.vendor) then
    raise exception 'FAIL hierarchy change lost assignment';
  end if;
  -- Switch identity inside the same transaction to verify leaf responsibility.
  perform set_config('request.jwt.claim.sub', f.vendor::text, true);
  update public.tasks set name='Forbidden leaf edit' where id=f.outside;
  if found then raise exception 'FAIL assigned leaf editable by vendor'; end if;
  insert into public.tasks(project_id,parent_task_id,name)
    values(f.project,f.outside,'Vendor child');
  update public.tasks set name='Vendor child edited' where parent_task_id=f.outside;
  if not found then raise exception 'FAIL vendor cannot edit leaf descendants'; end if;
  perform set_config('request.jwt.claim.sub', f.owner::text, true);
  update public.tasks set assignee_id=null where id=f.outside;
  update public.tasks set assignee_id=null where id=f.root;
end $$;
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ declare f record; caught boolean := false;
begin
  select * into f from phase_test_ids;
  if exists(select 1 from public.tasks where project_id=f.project) then raise exception 'FAIL revoked visibility'; end if;
  begin insert into public.tasks(project_id,parent_task_id,name) values(f.project,f.root,'Forbidden after revocation');
  exception when insufficient_privilege then caught := true; end;
  if not caught then raise exception 'FAIL revoked write'; end if;
end $$;
reset role;
rollback;
select 'PASS: scoped read/create/edit/delete, root protection, assignment protection, last-child recreation, revocation; rolled back' as result;
