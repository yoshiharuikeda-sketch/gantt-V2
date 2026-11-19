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

-- Default remains assigned root + child.
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
select public.create_vendor_update_request(project,'担当範囲の検証',array[vendor]) from phase_test_ids;
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ begin
  if (select count(*) from public.tasks where project_id=(select project from phase_test_ids)) <> 2 then
    raise exception 'FAIL default scope changed';
  end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
update public.project_members set vendor_view_task_ids=array[(select child from phase_test_ids),(select outside from phase_test_ids)]
where project_id=(select project from phase_test_ids) and role='vendor';
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ declare f record; n integer; begin
  select * into f from phase_test_ids;
  if not exists(select 1 from public.tasks where id=f.root) then raise exception 'FAIL assigned root hidden'; end if;
  if (select count(*) from public.tasks where project_id=f.project) <> 3 then raise exception 'FAIL additive scope'; end if;
  update public.tasks set name='Allowed' where id=f.child;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL child with hidden ancestor not editable'; end if;
  update public.tasks set name='Forbidden' where id=f.outside;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL extra visibility granted edit'; end if;
  delete from public.tasks where id=f.outside;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL extra visibility granted delete'; end if;
  update public.project_members set vendor_view_task_ids=null where project_id=f.project and user_id=f.vendor;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL vendor changed own scope'; end if;
  if not exists(select 1 from public.vendor_task_access(f.project) where id=f.child and edit) then
    raise exception 'FAIL hidden ancestor edit metadata';
  end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
update public.project_members set vendor_view_task_ids='{}' where project_id=(select project from phase_test_ids) and role='vendor';
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ declare n integer; begin
  if (select count(*) from public.tasks where project_id=(select project from phase_test_ids)) <> 2 then raise exception 'FAIL empty extras removed assigned scope'; end if;
  update public.tasks set name='Hidden edit' where id=(select child from phase_test_ids);
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL assigned child lost edit permission'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from phase_test_ids;
set local role authenticated;
update public.project_members set vendor_view_task_ids=null where project_id=(select project from phase_test_ids) and role='vendor';
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from phase_test_ids;
set local role authenticated;
do $$ begin
  if (select count(*) from public.tasks where project_id=(select project from phase_test_ids)) <> 2 then raise exception 'FAIL restore default'; end if;
end $$;
reset role;
rollback;
select 'PASS: default/additional/cleared/restored visibility; read-only expansion; assigned scope preserved; self-change denied; rolled back' as result;
