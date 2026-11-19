-- Run after 023 in a disposable DB with at least five profiles and admin access.
-- Fixtures and all notifications are rolled back.
begin;
create temp table update_test_ids as select gen_random_uuid() project,gen_random_uuid() other_project,
  gen_random_uuid() root,gen_random_uuid() child,gen_random_uuid() outside,
  (array_agg(id order by id))[1] owner,(array_agg(id order by id))[2] editor,
  (array_agg(id order by id))[3] vendor,(array_agg(id order by id))[4] vendor2,
  (array_agg(id order by id))[5] viewer from public.profiles;
do $$ begin
  if (select viewer is null from update_test_ids) then raise exception 'Need five profiles'; end if;
end $$;
grant select on update_test_ids to authenticated;
insert into public.projects(id,name,owner_id)
select project,'Update request test',owner from update_test_ids union all
select other_project,'Other project',owner from update_test_ids;
insert into public.project_members(project_id,user_id,role)
select project,owner,'owner' from update_test_ids union all
select project,editor,'editor' from update_test_ids union all
select project,vendor,'vendor' from update_test_ids union all
select project,vendor2,'vendor' from update_test_ids union all
select project,viewer,'viewer' from update_test_ids union all
select other_project,vendor,'vendor' from update_test_ids;
insert into public.tasks(id,project_id,name,assignee_id)
select root,project,'Assigned root',vendor from update_test_ids;
insert into public.tasks(id,project_id,name,parent_task_id)
select child,project,'Assigned child',root from update_test_ids;
insert into public.tasks(id,project_id,name)
select outside,project,'Outside' from update_test_ids;

select set_config('request.jwt.claim.sub',vendor::text,true) from update_test_ids;
set local role authenticated;
do $$ declare f record; n integer; begin
  select * into f from update_test_ids;
  update public.tasks set name='Blocked' where id=f.child;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL default lock'; end if;
  if exists(select 1 from public.vendor_task_access(f.project) where edit or "create") then raise exception 'FAIL default metadata'; end if;
  begin
    insert into public.tasks(project_id,name,parent_task_id) values(f.project,'Blocked',f.root);
    raise exception 'FAIL locked insert';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_vendor_update_request(f.project,'Self grant',array[f.vendor]);
    raise exception 'FAIL vendor self grant';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',editor::text,true) from update_test_ids;
set local role authenticated;
select public.create_vendor_update_request(project,'月次報告',array[vendor,vendor2],'進捗を更新してください','2026-10-31') from update_test_ids;
do $$ declare f record; begin
  select * into f from update_test_ids;
  if (select count(*) from public.vendor_update_recipients where project_id=f.project)<>2 then raise exception 'FAIL recipients'; end if;
  begin
    perform public.create_vendor_update_request(f.project,'Duplicate',array[f.vendor]);
    raise exception 'FAIL overlapping request';
  exception when unique_violation then null; end;
  begin
    perform public.create_vendor_update_request(f.project,'Wrong recipient',array[f.viewer]);
    raise exception 'FAIL non vendor recipient';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',vendor::text,true) from update_test_ids;
set local role authenticated;
do $$ declare f record; n integer; r uuid; begin
  select * into f from update_test_ids;
  if (select count(*) from public.vendor_update_requests where project_id=f.project)<>1 then raise exception 'FAIL vendor request visibility'; end if;
  if (select count(*) from public.vendor_update_recipients where project_id=f.project)<>1 then raise exception 'FAIL vendor sees another recipient'; end if;
  if public.vendor_edit_request_open(f.other_project) then raise exception 'FAIL cross project grant'; end if;
  update public.tasks set name='Allowed',start_date='2026-10-01',end_date='2026-10-03' where id=f.child;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL requested edit'; end if;
  if not exists(select 1 from public.tasks where id=f.root and start_date='2026-10-01') then raise exception 'FAIL derived parent refresh'; end if;
  insert into public.tasks(project_id,name,parent_task_id) values(f.project,'Allowed child',f.root);
  insert into public.tasks(project_id,name,parent_task_id)
    select f.project,'Allowed grandchild',id from public.tasks where project_id=f.project and name='Allowed child';
  update public.tasks set progress=50 where project_id=f.project and name='Allowed grandchild';
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL nested descendant edit'; end if;
  if not exists(select 1 from public.vendor_task_access(f.project) a join public.tasks t on t.id=a.id
    where t.name='Allowed grandchild' and t.project_id=f.project and a.edit and a."create") then
    raise exception 'FAIL nested descendant permissions'; end if;

  update public.tasks set name='Forbidden' where id=f.outside;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL request expands assignment'; end if;
  delete from public.tasks where project_id=f.project and name='Allowed child';
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL requested delete'; end if;
  select id into r from public.vendor_update_recipients where project_id=f.project;
  perform public.finish_vendor_update_request(r,'complete');
  update public.tasks set name='After completion' where id=f.child;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL completion lock'; end if;
  delete from public.tasks where id=f.child;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL completion delete lock'; end if;
  if exists(select 1 from public.vendor_task_access(f.project) where edit or "create") then raise exception 'FAIL completed metadata'; end if;
  if not exists(select 1 from public.vendor_task_access(f.project) where id=f.child and scope) then raise exception 'FAIL completion removed assignment'; end if;
  begin
    perform public.finish_vendor_update_request(r,'complete');
    raise exception 'FAIL duplicate completion';
  exception when unique_violation then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from update_test_ids;
set local role authenticated;
do $$ declare f record; r uuid; begin
  select * into f from update_test_ids;
  if not exists(select 1 from public.vendor_update_recipients where project_id=f.project and vendor_id=f.vendor2 and status='pending') then raise exception 'FAIL other vendor changed'; end if;
  select id into r from public.vendor_update_recipients where project_id=f.project and vendor_id=f.vendor2;
  begin
    perform public.finish_vendor_update_request(r,'complete');
    raise exception 'FAIL owner completed on behalf of vendor';
  exception when insufficient_privilege then null; end;
  perform public.finish_vendor_update_request(r,'cancel');
  perform public.create_vendor_update_request(f.project,'次月報告',array[f.vendor]);
  if not exists(select 1 from public.notifications where user_id=f.owner and type='vendor_update_completed') then raise exception 'FAIL completion notification'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',viewer::text,true) from update_test_ids;
set local role authenticated;
do $$ declare f record; begin
  select * into f from update_test_ids;
  if exists(select 1 from public.vendor_update_requests where project_id=f.project) then raise exception 'FAIL viewer reads requests'; end if;
  begin
    perform public.create_vendor_update_request(f.project,'Viewer grant',array[f.vendor]);
    raise exception 'FAIL viewer grant';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
rollback;
select 'PASS: request roles, recipients, default/requested/completed writes, parent rollup, scope, duplicate requests, cancellation, re-request and notifications; rolled back' result;
