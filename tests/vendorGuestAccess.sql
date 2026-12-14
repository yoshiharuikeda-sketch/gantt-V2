-- Run after 027 or 028 in a disposable DB. Test Auth users and all fixtures roll back.
begin;
select set_config('guest.test.window',case when position('更新リクエスト中のみ編集できます。' in pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure))>0 then 'on' else 'off' end,true);
create temp table guest_fixture_users as select gen_random_uuid() id from generate_series(1,2);
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'guest-fixture-'||id::text||'@example.invalid','{}',now() from guest_fixture_users;
create temp table guest_test as select gen_random_uuid() project,gen_random_uuid() other_project,
  gen_random_uuid() company,gen_random_uuid() company2,gen_random_uuid() contact,
  gen_random_uuid() top,gen_random_uuid() anchor,gen_random_uuid() sibling,gen_random_uuid() child,gen_random_uuid() leaf,
  gen_random_uuid() other_anchor,gen_random_uuid() outside,
  (array_agg(id order by id))[1] owner,(array_agg(id order by id))[2] outsider from public.profiles where id in (select id from guest_fixture_users);
do $$ begin if (select outsider is null from guest_test) then raise exception 'Need two profiles'; end if; end $$;
grant select on guest_test to authenticated,service_role;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select owner,''internal'' from guest_test union all select outsider,''internal'' from guest_test';
  end if;
end $$;
insert into public.projects(id,name,owner_id) select project,'Guest project',owner from guest_test union all select other_project,'Other',outsider from guest_test;
insert into public.project_members(project_id,user_id,role) select project,owner,'owner' from guest_test union all select other_project,outsider,'owner' from guest_test;
insert into public.project_vendor_companies(id,project_id,name) select company,project,'A社' from guest_test union all select company2,project,'B社' from guest_test;
insert into public.member_directory(id,owner_id,name,email,company_name,kind) select contact,owner,'担当者','guest@example.com','A社','external' from guest_test;
insert into public.member_directory(owner_id,name,email,kind) select f.owner,'Fixture internal',lower(u.email),'internal' from guest_test f join auth.users u on u.id=f.owner;
insert into public.tasks(project_id,name,display_order) select project,'Earlier '||i,i from guest_test cross join generate_series(0,3) i;
insert into public.tasks(id,project_id,name,display_order) select top,project,'5',4 from guest_test;
insert into public.tasks(id,project_id,parent_task_id,name,assigned_company_id,display_order)
  select anchor,project,top,'5.1',company,5 from guest_test union all select sibling,project,top,'5.2',null,6 from guest_test;
insert into public.tasks(id,project_id,parent_task_id,name,display_order) select child,project,anchor,'5.1.1',7 from guest_test;
insert into public.tasks(id,project_id,parent_task_id,name,display_order) select leaf,project,child,'5.1.1.1',8 from guest_test;
insert into public.tasks(id,project_id,name,assigned_company_id,display_order) select other_anchor,project,'Other root',company,9 from guest_test;
insert into public.tasks(id,project_id,name,display_order) select outside,project,'Read only',10 from guest_test;
update public.project_vendor_companies set view_task_ids=array[(select outside from guest_test)] where id=(select company from guest_test);
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
select public.manage_vendor_links(project,'issue',jsonb_build_object('contact_id',contact,'company_id',company,'expires_at',now()+interval '30 days','token_hash',repeat('a',64))) from guest_test;
do $$ begin if current_setting('guest.test.window')='on' then perform public.create_vendor_update_request(project,'Initial window',array[company]) from guest_test; end if; end $$;
do $$ declare f record; begin select * into f from guest_test;
  if (select count(*) from public.member_directory where id=f.contact)<>1 then raise exception 'Directory owner read failed'; end if;
  begin perform public.vendor_guest_action(repeat('b',64),'read','{}'); raise exception 'FAIL authenticated guest RPC'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',outsider::text,true) from guest_test;
set local role authenticated;
do $$ declare f record; begin select * into f from guest_test;
  if to_regclass('public.app_members') is null and exists(select 1 from public.member_directory) then raise exception 'FAIL leaked contacts'; end if;
  begin perform public.manage_vendor_links(f.project,'list'); raise exception 'FAIL foreign link management'; exception when insufficient_privilege then null; end;
  begin insert into public.member_directory(owner_id,name,email,kind) values(f.owner,'Intruder','intruder@example.com','external'); raise exception 'FAIL foreign directory write'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'update public.app_members set status=''suspended'' where user_id=(select owner from guest_test)';
  end if;
end $$;
select public.open_vendor_guest(repeat('a',64),' GUEST@example.com ',repeat('b',64));
create function pg_temp.guest_act(action text,data jsonb default '{}') returns jsonb language sql as $$
  select public.vendor_guest_action(repeat('b',64),action,data||jsonb_build_object('link_hash',repeat('a',64))) $$;
do $$
#variable_conflict use_variable
declare f record; result jsonb; id uuid; v integer; history uuid; versions jsonb; begin select * into f from guest_test;
  begin perform public.open_vendor_guest(repeat('a',64),'other@example.com',repeat('c',64)); raise exception 'FAIL wrong email'; exception when insufficient_privilege then null; end;
  begin perform public.open_vendor_guest(repeat('c',64),'guest@example.com',repeat('c',64)); raise exception 'FAIL wrong token'; exception when insufficient_privilege then null; end;
  begin perform public.vendor_guest_action(repeat('b',64),'read',jsonb_build_object('link_hash',repeat('c',64))); raise exception 'FAIL mismatched link'; exception when insufficient_privilege then null; end;
  result:=pg_temp.guest_act('read');
  if jsonb_array_length(result->'tasks')<>5 then raise exception 'FAIL visibility: %',result->'tasks'; end if;
  if not exists(select 1 from jsonb_array_elements(result->'tasks') x where x->>'id'=f.anchor::text and x->>'wbs'='5.1' and x->>'editable'='false' and x->>'can_create'='true') then raise exception 'FAIL anchor/WBS'; end if;
  if exists(select 1 from jsonb_array_elements(result->'tasks') x where x->>'id'=f.outside::text and x->>'editable'='true') then raise exception 'FAIL read-only'; end if;
  foreach id in array array[f.anchor,f.sibling,f.outside,f.top] loop
    select version into v from public.tasks where tasks.id=id;
    begin perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'name','Forbidden')); raise exception 'FAIL edit boundary'; exception when insufficient_privilege then null; end;
    begin perform pg_temp.guest_act('delete',jsonb_build_object('id',id,'version',v)); raise exception 'FAIL delete boundary'; exception when insufficient_privilege then null; end;
  end loop;
  begin perform pg_temp.guest_act('create',jsonb_build_object('name','5.2 forbidden','parent_task_id',f.top)); raise exception 'FAIL sibling create'; exception when insufficient_privilege then null; end;
  perform pg_temp.guest_act('create',jsonb_build_object('name','New child','parent_task_id',f.anchor));
  select tasks.id,version into id,v from public.tasks where name='New child' and project_id=f.project;
  begin perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v-1,'name','Stale')); raise exception 'FAIL version conflict'; exception when serialization_failure then null; end;
  perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'name','Edited','progress',50));
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='delay_days') then
    select version into v from public.tasks where tasks.id=id;
    perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'delay_days',-2));
    result:=pg_temp.guest_act('read');
    if not exists(select 1 from jsonb_array_elements(result->'tasks') x where x->>'id'=id::text and x->>'delay_days'='-2') then raise exception 'FAIL guest delay roundtrip'; end if;
    select version into v from public.tasks where tasks.id=id;
    begin perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'delay_days',1.5)); raise exception 'FAIL fractional guest delay'; exception when invalid_parameter_value then null; end;
    perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'delay_days',null));
  end if;
  select version into v from public.tasks where tasks.id=id;
  if exists(select 1 from information_schema.columns where table_name='tasks' and column_name='progress_reported_at') then
    select version into v from public.tasks where tasks.id=id;
    perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'progress',40,'delay_days',2,'progress_reported_at','2026-12-06T03:00:00Z'));
    result:=pg_temp.guest_act('read');
    if not exists(select 1 from jsonb_array_elements(result->'tasks') x where x->>'id'=id::text and (x->>'progress_reported_at')::timestamptz='2026-12-06T03:00:00Z'::timestamptz) then raise exception 'FAIL guest report timestamp'; end if;
    if (result->'project'->>'progress_review_days')::integer<>7 then raise exception 'FAIL guest threshold'; end if;
    select version into v from public.tasks where tasks.id=id;
  end if;
  begin perform pg_temp.guest_act('update',jsonb_build_object('id',id,'version',v,'assigned_company_id',f.company2)); raise exception 'FAIL assignment escalation'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.guest_act('move',jsonb_build_object('id',id,'version',v,'parent_task_id',f.sibling)); raise exception 'FAIL move outside'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.guest_act('move',jsonb_build_object('id',id,'version',v,'parent_task_id',f.other_anchor)); raise exception 'FAIL move to other assigned root'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.guest_act('move',jsonb_build_object('id',id,'version',v,'parent_task_id',id)); raise exception 'FAIL cycle'; exception when invalid_parameter_value then null; end;
  perform pg_temp.guest_act('move',jsonb_build_object('id',id,'version',v,'parent_task_id',f.child));
  select version into v from public.tasks where tasks.id=f.child;
  begin perform pg_temp.guest_act('delete',jsonb_build_object('id',f.child,'version',v,'subtree_versions','{}'::jsonb)); raise exception 'FAIL subtree conflict'; exception when serialization_failure then null; end;
  select jsonb_object_agg(tasks.id::text,version) into versions from public.tasks where tasks.id in (f.child,f.leaf,id);
  perform pg_temp.guest_act('delete',jsonb_build_object('id',f.child,'version',v,'subtree_versions',versions));
  if exists(select 1 from public.tasks where tasks.id in (f.child,f.leaf,id)) then raise exception 'FAIL delete'; end if;
  select h.id into history from public.vendor_guest_history h where h.operation='delete' and h.project_id=f.project;
  perform pg_temp.guest_act('restore',jsonb_build_object('id',history));
  if (select count(*) from public.tasks where tasks.id in (f.child,f.leaf,id))<>3 then raise exception 'FAIL restore'; end if;
  begin perform pg_temp.guest_act('restore',jsonb_build_object('id',history)); raise exception 'FAIL double restore'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
-- Nested assignments prevent moving or deleting a containing subtree.
insert into public.tasks(project_id,parent_task_id,name,assigned_company_id) select project,child,'B nested',company2 from guest_test;
set local role service_role;
do $$ declare f record; v integer; begin select * into f from guest_test; select version into v from public.tasks where id=f.child;
  begin perform pg_temp.guest_act('delete',jsonb_build_object('id',f.child,'version',v)); raise exception 'FAIL nested assignment deletion'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.guest_act('move',jsonb_build_object('id',f.child,'version',v,'parent_task_id',f.anchor)); raise exception 'FAIL nested assignment move'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'update public.app_members set status=''active'' where user_id=(select owner from guest_test)';
  end if;
end $$;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
do $$ begin if current_setting('guest.test.window')='on' then perform public.finish_vendor_update_request(id,'cancel') from public.vendor_update_recipients where project_id=(select project from guest_test) and status='pending'; end if; end $$;
select public.create_vendor_update_request(project,'Please update',array[company]) from guest_test;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ declare f record; r uuid; v integer; begin select * into f from guest_test;
  select id into r from public.vendor_update_recipients where project_id=f.project and company_id=f.company and status='pending';
  perform pg_temp.guest_act('complete',jsonb_build_object('id',r));
  if not exists(select 1 from public.vendor_update_recipients where id=r and responded_email='guest@example.com' and status='completed' and responded_at is not null) then raise exception 'FAIL complete identity'; end if;
  select version into v from public.tasks where id=f.leaf;
  if current_setting('guest.test.window')='on' then
    begin perform pg_temp.guest_act('update',jsonb_build_object('id',f.leaf,'version',v,'name','Denied')); raise exception 'FAIL closed guest update'; exception when insufficient_privilege then null; end;
    begin perform pg_temp.guest_act('create',jsonb_build_object('parent_task_id',f.anchor,'name','Denied')); raise exception 'FAIL closed guest create'; exception when insufficient_privilege then null; end;
    begin perform pg_temp.guest_act('delete',jsonb_build_object('id',f.leaf,'version',v)); raise exception 'FAIL closed guest delete'; exception when insufficient_privilege then null; end;
    begin perform pg_temp.guest_act('move',jsonb_build_object('id',f.leaf,'version',v,'parent_task_id',f.anchor)); raise exception 'FAIL closed guest move'; exception when insufficient_privilege then null; end;
    begin perform pg_temp.guest_act('restore',jsonb_build_object('id',gen_random_uuid())); raise exception 'FAIL closed guest restore'; exception when insufficient_privilege then null; end;
    if exists(select 1 from jsonb_array_elements(pg_temp.guest_act('read')->'tasks') x where (x->>'editable')::boolean or (x->>'can_create')::boolean) then raise exception 'FAIL closed guest access'; end if;
  else perform pg_temp.guest_act('update',jsonb_build_object('id',f.leaf,'version',v,'name','Editable after completion')); end if;
end $$;
reset role;
-- Account vendors use the same scope, with request gating on the current schema.
insert into public.project_members(project_id,user_id,role,vendor_company_id) select project,outsider,'vendor',company from guest_test;
select set_config('request.jwt.claim.sub',outsider::text,true) from guest_test;
set local role authenticated;
do $$ declare f record; begin select * into f from guest_test;
  if current_setting('guest.test.window')='on' then
    begin update public.tasks set name='Denied' where id=f.leaf; if found then raise exception 'FAIL closed account update'; end if; exception when insufficient_privilege then null; end;
    begin insert into public.tasks(project_id,parent_task_id,name) values(f.project,f.anchor,'Denied'); raise exception 'FAIL closed account create'; exception when insufficient_privilege then null; end;
    begin delete from public.tasks where id=f.leaf; if found then raise exception 'FAIL closed account delete'; end if; exception when insufficient_privilege then null; end;
    begin perform public.apply_task_hierarchy(f.project,'[]','[]'); raise exception 'FAIL closed account hierarchy'; exception when insufficient_privilege then null; end;
    if exists(select 1 from public.vendor_task_access(f.project) where edit or "create") then raise exception 'FAIL closed account access'; end if;
  end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
do $$ begin if current_setting('guest.test.window')='on' then perform public.create_vendor_update_request(project,'Reopen window',array[company]) from guest_test; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub',outsider::text,true) from guest_test;
set local role authenticated;
do $$ declare f record; positions jsonb; versions jsonb; begin select * into f from guest_test;
  if exists(select 1 from public.tasks where name='B nested') then raise exception 'FAIL nested company visibility'; end if;
  update public.tasks set name='Account edit after completion',version=version+1 where id=f.leaf;
  if not found then raise exception 'FAIL account edit without request'; end if;
  select jsonb_build_array(jsonb_build_object('id',id,'parent_task_id',f.anchor,'display_order',display_order)),
    jsonb_build_array(jsonb_build_object('id',id,'version',version)) into positions,versions from public.tasks where id=f.leaf;
  perform public.apply_task_hierarchy(f.project,positions,versions);
  if not exists(select 1 from public.tasks where id=f.leaf and parent_task_id=f.anchor) then raise exception 'FAIL account hierarchy'; end if;
  select jsonb_build_array(jsonb_build_object('id',id,'parent_task_id',f.sibling,'display_order',display_order)),
    jsonb_build_array(jsonb_build_object('id',id,'version',version)) into positions,versions from public.tasks where id=f.leaf;
  begin perform public.apply_task_hierarchy(f.project,positions,versions); raise exception 'FAIL account move outside'; exception when insufficient_privilege then null; end;
  select jsonb_build_array(jsonb_build_object('id',id,'parent_task_id',f.top,'display_order',display_order)),
    jsonb_build_array(jsonb_build_object('id',id,'version',version)) into positions,versions from public.tasks where id=f.anchor;
  perform public.apply_task_hierarchy(f.project,positions,versions);
  if exists(select 1 from public.tasks where id=f.anchor and name<>'5.1') then raise exception 'FAIL anchor modified'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
do $$ begin if current_setting('guest.test.window')='on' then perform public.finish_vendor_update_request(id,'cancel') from public.vendor_update_recipients where project_id=(select project from guest_test) and status='pending'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub',outsider::text,true) from guest_test;
set local role authenticated;
do $$ begin if current_setting('guest.test.window')='on' then
  begin update public.tasks set name='After cancellation' where id=(select leaf from guest_test); if found then raise exception 'FAIL cancelled account update'; end if; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.vendor_task_access((select project from guest_test)) where edit or "create") then raise exception 'FAIL cancelled account metadata'; end if;
end if; end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ begin if current_setting('guest.test.window')='on' then
  begin perform pg_temp.guest_act('create',jsonb_build_object('parent_task_id',(select anchor from guest_test),'name','After cancellation')); raise exception 'FAIL cancelled guest create'; exception when insufficient_privilege then null; end;
  if exists(select 1 from jsonb_array_elements(pg_temp.guest_act('read')->'tasks') x where (x->>'editable')::boolean or (x->>'can_create')::boolean) then raise exception 'FAIL cancelled guest metadata'; end if;
end if; end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
do $$ begin if current_setting('guest.test.window')='on' then perform public.create_vendor_update_request(project,'Resume',array[company]) from guest_test; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ declare f record; task public.tasks; h uuid; begin select * into f from guest_test;
  perform pg_temp.guest_act('create',jsonb_build_object('name','Owner restore test','parent_task_id',f.anchor));
  select * into task from public.tasks where project_id=f.project and name='Owner restore test';
  perform pg_temp.guest_act('delete',jsonb_build_object('id',task.id,'version',task.version,'subtree_versions',jsonb_build_object(task.id::text,task.version)));
  select id into h from public.vendor_guest_history where project_id=f.project and task_name='Owner restore test' and operation='delete';
  perform set_config('guest.test.restore_id',h::text,true);
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
select public.manage_vendor_links(project,'history') from guest_test;
select public.manage_vendor_links(project,'restore',jsonb_build_object('id',current_setting('guest.test.restore_id'))) from guest_test;
do $$ begin if not exists(select 1 from public.tasks where name='Owner restore test') then raise exception 'FAIL owner restore'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ declare f record; task public.tasks; h uuid; begin select * into f from guest_test;
  select * into task from public.tasks where project_id=f.project and name='Owner restore test';
  perform pg_temp.guest_act('delete',jsonb_build_object('id',task.id,'version',task.version,'subtree_versions',jsonb_build_object(task.id::text,task.version)));
  select id into h from public.vendor_guest_history where project_id=f.project and task_name='Owner restore test' and operation='delete' and restored_at is null;
  update public.tasks set version=version+1 where id=f.anchor;
  begin perform pg_temp.guest_act('restore',jsonb_build_object('id',h)); raise exception 'FAIL restore overwrote later parent edit'; exception when serialization_failure then null; end;
end $$;
reset role;
update public.tasks set assigned_company_id=(select company2 from guest_test) where id=(select anchor from guest_test);
set local role service_role;
do $$ begin if jsonb_array_length(pg_temp.guest_act('read')->'history')<>0 then raise exception 'FAIL history leaked after scope revocation'; end if; end $$;
reset role;
update public.tasks set assigned_company_id=(select company from guest_test) where id=(select anchor from guest_test);
update public.member_directory set active=false where id=(select contact from guest_test);
set local role service_role;
do $$ begin begin perform pg_temp.guest_act('read'); raise exception 'FAIL disabled contact'; exception when insufficient_privilege then null; end; end $$;
reset role;
update public.member_directory set active=true where id=(select contact from guest_test);
update public.projects set status='completed' where id=(select project from guest_test);
set local role service_role;
do $$ begin begin perform pg_temp.guest_act('read'); raise exception 'FAIL completed project'; exception when insufficient_privilege then null; end; end $$;
reset role;
update public.projects set status='active' where id=(select project from guest_test);
update public.vendor_guest_links set expires_at=now()-interval '1 minute' where project_id=(select project from guest_test);
set local role service_role;
do $$ begin begin perform pg_temp.guest_act('read'); raise exception 'FAIL expired link'; exception when insufficient_privilege then null; end; end $$;
reset role;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'update public.app_members set status=''active'' where user_id=(select owner from guest_test)';
  end if;
end $$;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
select public.manage_vendor_links(project,'issue',jsonb_build_object('contact_id',contact,'company_id',company,'expires_at',now()+interval '30 days','token_hash',repeat('d',64))) from guest_test;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ begin begin perform pg_temp.guest_act('read'); raise exception 'FAIL old session after reissue'; exception when insufficient_privilege then null; end;
  begin perform public.open_vendor_guest(repeat('a',64),'guest@example.com',repeat('e',64)); raise exception 'FAIL old link after reissue'; exception when insufficient_privilege then null; end;
end $$;
select public.open_vendor_guest(repeat('d',64),'guest@example.com',repeat('e',64));
select public.open_vendor_guest(repeat('d',64),'guest@example.com',repeat('f',64));
select public.vendor_guest_action(repeat('f',64),'logout',jsonb_build_object('link_hash',repeat('d',64)));
do $$ begin begin perform public.vendor_guest_action(repeat('f',64),'read',jsonb_build_object('link_hash',repeat('d',64))); raise exception 'FAIL logout replay'; exception when insufficient_privilege then null; end; end $$;

reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from guest_test;
set local role authenticated;
select public.manage_vendor_links(project,'revoke',jsonb_build_object('id',(public.manage_vendor_links(project,'list')->0->>'id')::uuid)) from guest_test;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ begin begin perform public.vendor_guest_action(repeat('e',64),'read',jsonb_build_object('link_hash',repeat('d',64))); raise exception 'FAIL revoked link'; exception when insufficient_privilege then null; end; end $$;
reset role;
rollback;
