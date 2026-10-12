-- Execute after migration 019. All fixture changes are rolled back.
begin;
create temp table delete_project_fixture as
select gen_random_uuid() project_id, gen_random_uuid() task_id,
  (select id from public.profiles order by id limit 1) owner_id,
  (select id from public.profiles order by id offset 1 limit 1) editor_id;
grant select on delete_project_fixture to authenticated;
do $$ begin
  if exists(select 1 from delete_project_fixture where owner_id is null or editor_id is null) then
    raise exception 'Two existing profiles are required';
  end if;
  if has_function_privilege('anon', 'public.delete_owned_project(uuid)', 'EXECUTE') then
    raise exception 'FAIL: anonymous execution allowed';
  end if;
end $$;
insert into public.projects(id, name, owner_id)
select project_id, 'Project deletion regression fixture', owner_id from delete_project_fixture;
insert into public.project_members(project_id, user_id, role)
select project_id, owner_id, 'owner' from delete_project_fixture
union all select project_id, editor_id, 'editor' from delete_project_fixture;
insert into public.tasks(id, project_id, name, assignee_id)
select task_id, project_id, 'Assigned task fixture', editor_id from delete_project_fixture;
insert into public.snapshots(project_id, name, created_by)
select project_id, 'Deletion fixture', owner_id from delete_project_fixture;
select set_config('request.jwt.claim.sub', editor_id::text, true) from delete_project_fixture;
set local role authenticated;
do $$ begin
  begin
    perform public.delete_owned_project((select project_id from delete_project_fixture));
    raise exception 'FAIL: editor deleted project';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from public.tasks where id = (select task_id from delete_project_fixture)) then
    raise exception 'FAIL: rejected deletion changed tasks';
  end if;
end $$;
select set_config('request.jwt.claim.sub', owner_id::text, true) from delete_project_fixture;
set local role authenticated;
do $$ declare result uuid; begin
  result := public.delete_owned_project((select project_id from delete_project_fixture));
  if result is distinct from (select project_id from delete_project_fixture) then
    raise exception 'FAIL: unexpected deleted ID';
  end if;
end $$;
reset role;
do $$ declare target uuid := (select project_id from delete_project_fixture); begin
  if exists(select 1 from public.projects where id = target)
    or exists(select 1 from public.project_members where project_id = target)
    or exists(select 1 from public.tasks where project_id = target)
    or exists(select 1 from public.snapshots where project_id = target) then
    raise exception 'FAIL: related data remains';
  end if;
end $$;
rollback;
select 'PASS: owner deletion, editor rejection, member/task/snapshot cleanup; fixtures rolled back' as result;
