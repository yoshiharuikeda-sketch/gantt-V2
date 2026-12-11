begin;
create temp table side_users as select role,gen_random_uuid() id from unnest(array['owner','viewer','outsider']) role;
grant select on side_users to authenticated;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'side-'||id||'@example.invalid','{}',now() from side_users;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select id,''internal'' from side_users';
  end if;
end $$;
create temp table side_fixture as select gen_random_uuid() project,gen_random_uuid() parent,gen_random_uuid() leaf;
grant select on side_fixture to authenticated;
insert into public.projects(id,name,owner_id) select f.project,'Side task test',u.id from side_fixture f,side_users u where u.role='owner';
insert into public.project_members(project_id,user_id,role) select f.project,u.id,u.role from side_fixture f,side_users u where role<>'outsider';
select set_config('request.jwt.claim.sub',id::text,true) from side_users where role='owner';
set local role authenticated;
insert into public.tasks(id,project_id,name) select parent,project,'Main' from side_fixture;
insert into public.tasks(id,project_id,name) select leaf,project,'!! 納期の確認' from side_fixture;
do $$ declare sid uuid; begin
  if not exists(select 1 from public.tasks where id=(select parent from side_fixture) and not is_side_task) then raise exception 'FAIL default'; end if;
  if not exists(select 1 from public.tasks where id=(select leaf from side_fixture) and is_side_task and name='納期の確認' and parent_task_id is null) then raise exception 'FAIL standalone side task'; end if;
  update public.tasks set parent_task_id=(select parent from side_fixture) where id=(select leaf from side_fixture);
  if not exists(select 1 from public.tasks where id=(select leaf from side_fixture) and is_side_task and parent_task_id=(select parent from side_fixture)) then raise exception 'FAIL hierarchy'; end if;
  update public.tasks set parent_task_id=null where id=(select leaf from side_fixture);
  update public.tasks set name='！！写真確認' where id=(select leaf from side_fixture);
  if not exists(select 1 from public.tasks where id=(select leaf from side_fixture) and is_side_task and name='写真確認') then raise exception 'FAIL fullwidth'; end if;
  sid:=public.create_snapshot((select project from side_fixture),'Side saved',null);
  if not exists(select 1 from public.snapshots s,jsonb_array_elements(s.task_snapshots) t where s.id=sid and t->>'task_id'=(select leaf::text from side_fixture) and (t->>'is_side_task')::boolean) then raise exception 'FAIL snapshot'; end if;
  update public.tasks set is_side_task=false where id=(select leaf from side_fixture);
  if not exists(select 1 from public.tasks where id=(select leaf from side_fixture) and not is_side_task and name='写真確認') then raise exception 'FAIL regular conversion'; end if;
  begin update public.tasks set name='!! ' where id=(select leaf from side_fixture); raise exception 'FAIL empty prefix'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from side_users where role='viewer';
set local role authenticated;
do $$ begin
  update public.tasks set is_side_task=true where id=(select leaf from side_fixture);
  if found then raise exception 'FAIL viewer write'; end if;
  if not exists(select 1 from public.tasks where id=(select leaf from side_fixture)) then raise exception 'FAIL viewer read'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from side_users where role='outsider';
set local role authenticated;
do $$ begin
  if exists(select 1 from public.tasks where project_id=(select project from side_fixture)) then raise exception 'FAIL outsider read'; end if;
end $$;
reset role;
rollback;
