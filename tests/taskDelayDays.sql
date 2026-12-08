begin;
create temp table delay_users as select role,gen_random_uuid() id from unnest(array['owner','viewer','outsider']) role;
grant select on delay_users to authenticated;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'delay-'||id||'@example.invalid','{}',now() from delay_users;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select id,''internal'' from delay_users';
  end if;
end $$;
create temp table delay_fixture as select gen_random_uuid() project,gen_random_uuid() parent,gen_random_uuid() leaf;
grant select on delay_fixture to authenticated;
insert into public.projects(id,name,owner_id) select f.project,'Delay test',u.id from delay_fixture f,delay_users u where u.role='owner';
insert into public.project_members(project_id,user_id,role) select f.project,u.id,u.role from delay_fixture f,delay_users u where role<>'outsider';
select set_config('request.jwt.claim.sub',id::text,true) from delay_users where role='owner';
set local role authenticated;
insert into public.tasks(id,project_id,name) select parent,project,'Parent' from delay_fixture;
insert into public.tasks(id,project_id,parent_task_id,name,start_date,end_date) select leaf,project,parent,'Leaf','2026-12-01','2026-12-10' from delay_fixture;
do $$ declare days integer; v integer; sid uuid; begin
  if (select delay_days from public.tasks where id=(select leaf from delay_fixture)) is not null then raise exception 'FAIL unreported default'; end if;
  foreach days in array array[-2,0,3] loop
    update public.tasks set delay_days=days,version=version+1 where id=(select leaf from delay_fixture);
    if (select delay_days from public.tasks where id=(select leaf from delay_fixture)) is distinct from days then raise exception 'FAIL signed delay'; end if;
    if not exists(select 1 from public.tasks where id=(select leaf from delay_fixture) and start_date='2026-12-01' and end_date='2026-12-10' and progress=0) then raise exception 'FAIL changed plan/progress'; end if;
  end loop;
  sid:=public.create_snapshot((select project from delay_fixture),'Delay saved',null);
  if not exists(select 1 from public.snapshots s,jsonb_array_elements(s.task_snapshots) t where s.id=sid and t->>'task_id'=(select leaf::text from delay_fixture) and (t->>'delay_days')::integer=3) then raise exception 'FAIL snapshot'; end if;
  select version into v from public.tasks where id=(select leaf from delay_fixture);
  update public.tasks set delay_days=-5,version=version+1 where id=(select leaf from delay_fixture) and version=v-1;
  if found then raise exception 'FAIL stale update'; end if;
  update public.tasks set delay_days=null,version=version+1 where id=(select leaf from delay_fixture);
  if (select delay_days from public.tasks where id=(select leaf from delay_fixture)) is not null then raise exception 'FAIL clear'; end if;
  begin update public.tasks set delay_days=2 where id=(select parent from delay_fixture); raise exception 'FAIL phase'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from delay_users where role='viewer';
set local role authenticated;
do $$ begin
  update public.tasks set delay_days=9 where id=(select leaf from delay_fixture);
  if found then raise exception 'FAIL viewer write'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from delay_users where role='outsider';
set local role authenticated;
do $$ begin
  if exists(select 1 from public.tasks where project_id=(select project from delay_fixture)) then raise exception 'FAIL outsider read'; end if;
end $$;
reset role;
rollback;
