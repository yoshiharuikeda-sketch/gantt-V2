-- Run after 019 and 024 in a disposable DB with seven profiles. No fixtures persist.
begin;
create temp table company_test as select gen_random_uuid() project,gen_random_uuid() other_project,
  gen_random_uuid() company,gen_random_uuid() company2,gen_random_uuid() other_company,
  gen_random_uuid() root,gen_random_uuid() child,gen_random_uuid() outside,gen_random_uuid() leaf,
  (array_agg(id order by id))[1] owner,(array_agg(id order by id))[2] editor,
  (array_agg(id order by id))[3] a,(array_agg(id order by id))[4] b,
  (array_agg(id order by id))[5] c,(array_agg(id order by id))[6] newcomer,
  (array_agg(id order by id))[7] outsider from public.profiles;
do $$ begin if (select outsider is null from company_test) then raise exception 'Need seven profiles'; end if; end $$;
grant select on company_test to authenticated;
insert into public.projects(id,name,owner_id)
select project,'Company test',owner from company_test union all select other_project,'Other project',owner from company_test;
insert into public.project_members(project_id,user_id,role)
select project,owner,'owner' from company_test union all select project,editor,'editor' from company_test union all
select project,a,'vendor' from company_test union all select project,b,'vendor' from company_test union all
select project,c,'vendor' from company_test union all select project,newcomer,'vendor' from company_test union all
select other_project,a,'vendor' from company_test;
insert into public.project_vendor_companies(id,project_id,name)
select company,project,'A社' from company_test union all select company2,project,'B社' from company_test union all
select other_company,other_project,'A社' from company_test;
update public.project_members set vendor_company_id=(select company from company_test)
where project_id=(select project from company_test) and user_id in (select a from company_test union all select b from company_test);
update public.project_members set vendor_company_id=(select company2 from company_test)
where project_id=(select project from company_test) and user_id=(select c from company_test);
update public.project_members set vendor_company_id=(select other_company from company_test)
where project_id=(select other_project from company_test) and user_id=(select a from company_test);
insert into public.tasks(id,project_id,name,assigned_company_id)
select root,project,'Company root',company from company_test;
insert into public.tasks(id,project_id,name,parent_task_id)
select child,project,'Company child',root from company_test union all select outside,project,'Read only root',null from company_test;
insert into public.tasks(id,project_id,name,parent_task_id) select leaf,project,'Read only leaf',outside from company_test;
update public.project_vendor_companies set view_task_ids=array[(select outside from company_test)] where id=(select company from company_test);
create temp table company_request_target(id uuid);
grant select on company_request_target to authenticated;
-- Legacy personal shares cannot bypass company settings.
insert into public.share_scopes(project_id,shared_with_user_id,share_type,scope_ids)
select project,c,'full','{}'::uuid[] from company_test;

select set_config('request.jwt.claim.sub',owner::text,true) from company_test;
set local role authenticated;
do $$ declare f record; begin select * into f from company_test;
  update public.project_vendor_companies set name='A社改称' where id=f.company;
  if not exists(select 1 from public.tasks where id=f.root and assigned_company_id=f.company) then raise exception 'FAIL rename lost assignment'; end if;
  begin
    update public.project_members set vendor_company_id=f.other_company where project_id=f.project and user_id=f.a;
    raise exception 'FAIL cross-project membership';
  exception when foreign_key_violation then null; end;
  begin
    update public.tasks set assigned_company_id=null,assignee_id=f.a where id=f.root;
    raise exception 'FAIL new personal vendor assignment';
  exception when invalid_parameter_value then null; end;
  begin
    update public.tasks set assigned_company_id=f.other_company where id=f.root;
    raise exception 'FAIL cross-project assignment';
  exception when foreign_key_violation then null; end;
  begin
    update public.project_vendor_companies set view_task_ids=array[f.other_company] where id=f.company;
    raise exception 'FAIL foreign scope';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',a::text,true) from company_test;
set local role authenticated;
do $$ declare f record; n integer; begin select * into f from company_test;
  if (select count(*) from public.tasks where project_id=f.project)<>4 then raise exception 'FAIL assigned plus added reads'; end if;
  if (select count(*) from public.project_vendor_companies where project_id=f.project)<>1 then raise exception 'FAIL company isolation'; end if;
  if public.vendor_edit_request_open(f.project) then raise exception 'FAIL default lock'; end if;
  update public.tasks set progress=10 where id=f.child; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL default write lock'; end if;
  update public.project_members set vendor_company_id=f.company2 where project_id=f.project and user_id=f.a; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL self membership'; end if;
  update public.project_vendor_companies set name='Spoofed' where id=f.company; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL vendor rename'; end if;
  begin
    insert into public.project_vendor_companies(project_id,name) values(f.project,'Spoofed');
    raise exception 'FAIL vendor create';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set vendor_company_name='Spoofed' where id=f.a;
    raise exception 'FAIL profile spoof';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_vendor_update_request(f.project,'Self grant',array[f.company]);
    raise exception 'FAIL vendor request';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',editor::text,true) from company_test;
set local role authenticated;
do $$ declare f record; n integer; begin select * into f from company_test;
  update public.project_vendor_companies set name='Editor rename' where id=f.company; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL editor rename'; end if;
  update public.project_members set vendor_company_id=f.company where project_id=f.project and user_id=f.c; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL editor membership'; end if;
  perform public.create_vendor_update_request(f.project,'Company request',array[f.company,f.company2,f.company]);
  if (select count(*) from public.vendor_update_recipients where project_id=f.project)<>2 then raise exception 'FAIL company recipients'; end if;
  begin
    perform public.create_vendor_update_request(f.project,'Duplicate',array[f.company]);
    raise exception 'FAIL duplicate request';
  exception when unique_violation then null; end;
  begin
    perform public.create_vendor_update_request(f.project,'Cross project',array[f.other_company]);
    raise exception 'FAIL cross project request';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
-- Both company members receive notifications; no email is sent.
do $$ declare f record; begin select * into f from company_test;
  if (select count(*) from public.notifications where user_id in (f.a,f.b) and type='vendor_update_requested' and data->>'project_id'=f.project::text)<>2 then raise exception 'FAIL notify both members'; end if;
end $$;
select set_config('request.jwt.claim.sub',b::text,true) from company_test;
set local role authenticated;
do $$ declare f record; n integer; begin select * into f from company_test;
  if (select count(*) from public.tasks where project_id=f.project)<>4 then raise exception 'FAIL shared company visibility'; end if;
  if (select count(*) from public.vendor_update_recipients where project_id=f.project)<>1 then raise exception 'FAIL recipient privacy'; end if;
  if not public.vendor_edit_request_open(f.project) then raise exception 'FAIL shared request'; end if;
  update public.tasks set progress=20,start_date='2026-11-01',end_date='2026-11-03' where id=f.child; get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL company member edit'; end if;
  if not exists(select 1 from public.tasks where id=f.root and start_date='2026-11-01') then raise exception 'FAIL derived parent dates'; end if;
  update public.tasks set name='Forbidden' where id=f.outside; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL extra read enables edit'; end if;
  update public.tasks set name='Forbidden' where id=f.root; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL assigned root edit'; end if;
  insert into public.tasks(project_id,name,parent_task_id) values(f.project,'Company created',f.root);
  delete from public.tasks where project_id=f.project and name='Company created'; get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL company create delete'; end if;
end $$;
reset role;
-- Joining a company inherits its open request; leaving revokes access.
select set_config('request.jwt.claim.sub',owner::text,true) from company_test;
set local role authenticated;
update public.project_members set vendor_company_id=(select company from company_test)
where project_id=(select project from company_test) and user_id=(select newcomer from company_test);
reset role;
select set_config('request.jwt.claim.sub',newcomer::text,true) from company_test;
set local role authenticated;
do $$ begin
  if not public.vendor_edit_request_open((select project from company_test)) then raise exception 'FAIL newcomer request'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from company_test;
set local role authenticated;
update public.project_members set vendor_company_id=null where project_id=(select project from company_test) and user_id=(select newcomer from company_test);
reset role;
select set_config('request.jwt.claim.sub',newcomer::text,true) from company_test;
set local role authenticated;
do $$ begin
  if exists(select 1 from public.tasks where project_id=(select project from company_test)) then raise exception 'FAIL leave visibility'; end if;
  if public.vendor_edit_request_open((select project from company_test)) then raise exception 'FAIL leave edit'; end if;
end $$;
reset role;
insert into company_request_target select id from public.vendor_update_recipients
where company_id=(select company from company_test);
-- A member of another company cannot finish the target company's request.
select set_config('request.jwt.claim.sub',c::text,true) from company_test;
set local role authenticated;
do $$ declare f record; r uuid; begin select * into f from company_test;
  begin
    perform public.finish_vendor_update_request((select id from company_request_target),'complete');
    raise exception 'FAIL other company completion';
  exception when insufficient_privilege then null; end;
  if exists(select 1 from public.tasks where project_id=f.project) then raise exception 'FAIL personal share bypass'; end if;
  if (select count(*) from public.vendor_update_recipients where project_id=f.project)<>1 then raise exception 'FAIL other company recipient'; end if;
end $$;
reset role;
-- A finishes; B immediately loses edit rights while keeping reads.
select set_config('request.jwt.claim.sub',a::text,true) from company_test;
set local role authenticated;
select public.finish_vendor_update_request(id,'complete') from public.vendor_update_recipients where company_id=(select company from company_test) and status='pending';
do $$ declare f record; begin select * into f from company_test;
  if public.vendor_edit_request_open(f.other_project) then raise exception 'FAIL same-name other project'; end if;
  if not exists(select 1 from public.vendor_update_recipients where company_id=f.company and responded_by=f.a and status='completed') then raise exception 'FAIL completion actor'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',b::text,true) from company_test;
set local role authenticated;
do $$ declare f record; n integer; begin select * into f from company_test;
  if public.vendor_edit_request_open(f.project) then raise exception 'FAIL company completion lock'; end if;
  update public.tasks set progress=90 where id=f.child; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL coworker save after completion'; end if;
  if (select count(*) from public.tasks where project_id=f.project)<>4 then raise exception 'FAIL completion removed reads'; end if;
  if exists(select 1 from public.vendor_task_access(f.project) where edit or "create") then raise exception 'FAIL completion access metadata'; end if;
  begin
    insert into public.tasks(project_id,name,parent_task_id) values(f.project,'After completion',f.root);
    raise exception 'FAIL completed insert';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Non-members cannot see companies, tasks or requests even if they know the IDs.
select set_config('request.jwt.claim.sub',outsider::text,true) from company_test;
set local role authenticated;
do $$ declare f record; begin select * into f from company_test;
  if exists(select 1 from public.tasks where project_id=f.project)
    or exists(select 1 from public.project_vendor_companies where project_id=f.project)
    or exists(select 1 from public.vendor_update_requests where project_id=f.project) then raise exception 'FAIL non-member visibility'; end if;
  begin
    perform public.finish_vendor_update_request((select id from company_request_target),'complete');
    raise exception 'FAIL non-member completion';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- A deleted read root must not prevent renaming a company.
select set_config('request.jwt.claim.sub',owner::text,true) from company_test;
set local role authenticated;
delete from public.tasks where id=(select outside from company_test);
update public.project_vendor_companies set name='A社再改称' where id=(select company from company_test);
reset role;
-- Cancellation/reissue and owner project deletion must still work.
select set_config('request.jwt.claim.sub',owner::text,true) from company_test;
set local role authenticated;
select public.finish_vendor_update_request(id,'cancel') from public.vendor_update_recipients where company_id=(select company2 from company_test) and status='pending';
select public.create_vendor_update_request(project,'Reissue',array[company]) from company_test;
select public.delete_owned_project(project) from company_test;
reset role;
do $$ begin
  if exists(select 1 from public.project_vendor_companies where project_id=(select project from company_test)) then raise exception 'FAIL deletion cascade'; end if;
end $$;
rollback;
