begin;
create temp table material_users as select role, gen_random_uuid() id from unnest(array['owner','editor','viewer','limited_viewer','vendor','outsider']) role;
grant select on material_users to authenticated;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'material-'||id||'@example.invalid','{}',now() from material_users;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select id,''internal'' from material_users';
  end if;
end $$;
create temp table material_fixture as select gen_random_uuid() project, gen_random_uuid() other_project,
  gen_random_uuid() normal, gen_random_uuid() side, gen_random_uuid() foreign_task, gen_random_uuid() company;
grant select on material_fixture to authenticated;
insert into public.projects(id,name,owner_id)
select f.project,'Materials test',u.id from material_fixture f,material_users u where u.role='owner'
union all select f.other_project,'Other materials test',u.id from material_fixture f,material_users u where u.role='owner';
insert into public.project_members(project_id,user_id,role)
select f.project,u.id,u.role from material_fixture f,material_users u where u.role<>'outsider'
union all select f.other_project,u.id,'owner' from material_fixture f,material_users u where u.role='owner';
insert into public.project_vendor_companies(id,project_id,name)
select company,project,'Materials company' from material_fixture;
update public.project_members set vendor_company_id=(select company from material_fixture) where project_id=(select project from material_fixture) and role='vendor';
insert into public.tasks(id,project_id,name,assignee_id)
select f.normal,f.project,'Normal',null from material_fixture f
union all select f.side,f.project,'!! Side',u.id from material_fixture f,material_users u where u.role='limited_viewer'
union all select f.foreign_task,f.other_project,'Foreign',null from material_fixture f;
update public.project_vendor_companies set view_task_ids=array[(select side from material_fixture)] where id=(select company from material_fixture);

select set_config('request.jwt.claim.sub',id::text,true) from material_users where role='owner';
set local role authenticated;
do $$ declare f record; begin
  select * into f from material_fixture;
  insert into public.project_drive_materials(project_id,task_id,file_id,name,mime_type)
  values (f.project,null,'file_1','Project document','application/pdf'),
         (f.project,f.normal,'file_1','Normal document','application/pdf'),
         (f.project,f.side,'file_1','Side document','application/pdf'),
         (f.other_project,f.foreign_task,'file_2','Foreign document','application/pdf');
  insert into public.project_drive_materials(project_id,task_id,file_id,name,mime_type)
  values (f.project,null,'file_1','Duplicate','application/pdf'),(f.project,f.side,'file_1','Duplicate','application/pdf')
  on conflict (project_id,task_id,file_id) do nothing;
  if (select count(*) from public.project_drive_materials where project_id=f.project)<>3 then raise exception 'FAIL scope or duplicate'; end if;
  begin
    update public.project_drive_materials set task_id=f.normal where project_id=f.project and task_id is null;
    raise exception 'FAIL material update permitted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.project_drive_materials(project_id,task_id,file_id,name,mime_type) values(f.project,f.foreign_task,'invalid','Invalid','application/pdf');
    raise exception 'FAIL cross-project task';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.project_drive_materials(project_id,file_id,name,mime_type) values(f.project,'../invalid','Invalid','application/pdf');
    raise exception 'FAIL invalid file ID';
  exception when check_violation then null; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub',id::text,true) from material_users where role='editor';
set local role authenticated;
do $$ declare f record; affected integer; begin
  select * into f from material_fixture;
  insert into public.project_drive_materials(project_id,task_id,file_id,name,mime_type) values(f.project,f.side,'editor_file','Editor document','application/pdf');
  delete from public.project_drive_materials where project_id=f.project and task_id=f.side and file_id='editor_file';
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'FAIL editor unlink'; end if;
  begin
    insert into public.project_drive_materials(project_id,file_id,name,mime_type) values(f.other_project,'editor_file','Invalid','application/pdf');
    raise exception 'FAIL cross-project insert';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ declare u record; f record; n integer; affected integer; begin
  select * into f from material_fixture;
  for u in select * from material_users where role in ('viewer','limited_viewer','vendor','outsider') loop
    perform set_config('request.jwt.claim.sub',u.id::text,true);
    set local role authenticated;
    select count(*) into n from public.project_drive_materials where project_id=f.project;
    if n<>(case u.role when 'viewer' then 3 when 'outsider' then 0 else 1 end) then raise exception 'FAIL % has % material rows',u.role,n; end if;
    if u.role in ('limited_viewer','vendor') and not exists(select 1 from public.project_drive_materials where task_id=f.side) then raise exception 'FAIL scoped side material %',u.role; end if;
    if exists(select 1 from public.project_drive_materials where project_id=f.other_project) then raise exception 'FAIL other project'; end if;
    delete from public.project_drive_materials where project_id=f.project;
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'FAIL readonly delete %',u.role; end if;
    begin
      insert into public.project_drive_materials(project_id,task_id,file_id,name,mime_type) values(f.project,f.side,'readonly','Readonly','application/pdf');
      raise exception 'FAIL readonly insert %',u.role;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;

select set_config('request.jwt.claim.sub','',true);
set local role anon;
do $$ begin
  begin perform * from public.project_drive_materials; raise exception 'FAIL anon read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub',id::text,true) from material_users where role='owner';
set local role authenticated;
delete from public.tasks where id=(select side from material_fixture);
do $$ begin
  if exists(select 1 from public.project_drive_materials where task_id=(select side from material_fixture)) then raise exception 'FAIL task cascade'; end if;
  if (select count(*) from public.project_drive_materials where project_id=(select project from material_fixture))<>2 then raise exception 'FAIL cascade removed other scopes'; end if;
end $$;
reset role;
delete from public.projects where id=(select project from material_fixture);
do $$ begin
  if exists(select 1 from public.project_drive_materials where project_id=(select project from material_fixture)) then raise exception 'FAIL project cascade'; end if;
end $$;
rollback;
