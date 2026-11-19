begin;
create temp table company_delete_fixture as select gen_random_uuid() project,
  '00000000-0000-0000-0000-000000000001'::uuid owner,
  '00000000-0000-0000-0000-000000000003'::uuid vendor;
insert into public.projects(id,name,owner_id) select project,'Company delete test',owner from company_delete_fixture;
insert into public.project_vendor_companies(project_id,name)
select project,name from company_delete_fixture cross join unnest(array['member','task','history','scope','unused','empty scope']) name;
insert into public.project_members(project_id,user_id,role,vendor_company_id)
select f.project,f.vendor,'vendor',c.id from company_delete_fixture f join public.project_vendor_companies c on c.project_id=f.project and c.name='member';
insert into public.tasks(project_id,name,assigned_company_id)
select project_id,'Assigned task',id from public.project_vendor_companies where project_id=(select project from company_delete_fixture) and name='task';
insert into public.vendor_update_requests(project_id,name,requester_id)
select project,'Historical request',owner from company_delete_fixture;
insert into public.vendor_update_recipients(request_id,project_id,company_id,status,responded_at)
select r.id,r.project_id,c.id,'completed',now() from public.vendor_update_requests r join public.project_vendor_companies c on c.project_id=r.project_id and c.name='history' where r.project_id=(select project from company_delete_fixture);
update public.project_vendor_companies set view_task_ids=array[(select id from public.tasks where project_id=(select project from company_delete_fixture))] where project_id=(select project from company_delete_fixture) and name='scope';
update public.project_vendor_companies set view_task_ids='{}' where project_id=(select project from company_delete_fixture) and name='empty scope';
do $$ declare label text; affected integer; begin
  foreach label in array array['member','task','history'] loop
    begin
      delete from public.project_vendor_companies where project_id=(select project from company_delete_fixture) and name=label;
      raise exception 'FAIL: company with % reference deleted',label;
    exception when foreign_key_violation then null; end;
  end loop;
  delete from public.project_vendor_companies where project_id=(select project from company_delete_fixture) and name='scope' and (view_task_ids is null or view_task_ids='{}');
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL: company with scope deleted'; end if;
  delete from public.project_vendor_companies where project_id=(select project from company_delete_fixture) and name in ('unused','empty scope') and (view_task_ids is null or view_task_ids='{}');
  get diagnostics affected=row_count;
  if affected<>2 then raise exception 'FAIL: unused company deletion'; end if;
end $$;
set local role authenticated;
do $$ begin
  begin
    delete from public.project_vendor_companies;
    raise exception 'FAIL: browser role may delete companies directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
