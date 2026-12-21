begin;
create temp table draft_fixture as select gen_random_uuid() owner,gen_random_uuid() viewer,
  gen_random_uuid() project,gen_random_uuid() company,gen_random_uuid() company_other,
  gen_random_uuid() contact,gen_random_uuid() contact_other,
  gen_random_uuid() root,gen_random_uuid() task,gen_random_uuid() outside,gen_random_uuid() review,
  gen_random_uuid() new_task,gen_random_uuid() comment;
grant select on draft_fixture to authenticated,service_role;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select owner,'draft-owner@example.invalid','{}'::jsonb,now() from draft_fixture union all
select viewer,'draft-viewer@example.invalid','{}'::jsonb,now() from draft_fixture;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select owner,''internal'' from draft_fixture union all select viewer,''internal'' from draft_fixture';
  end if;
end $$;
insert into public.member_directory(owner_id,name,email,kind) select owner,'Draft owner','draft-owner@example.invalid','internal' from draft_fixture;
insert into public.projects(id,name,owner_id) select project,'Draft fixture',owner from draft_fixture;
insert into public.project_members(project_id,user_id,role) select project,owner,'owner' from draft_fixture union all select project,viewer,'viewer' from draft_fixture;
insert into public.project_vendor_companies(id,project_id,name) select company,project,'A社' from draft_fixture union all select company_other,project,'B社' from draft_fixture;
insert into public.member_directory(id,owner_id,name,email,kind) select contact,owner,'A担当','guest-draft@example.invalid','external' from draft_fixture union all select contact_other,owner,'B担当','guest-draft-other@example.invalid','external' from draft_fixture;
insert into public.tasks(id,project_id,name,assigned_company_id,display_order)
select root,project,'Assigned parent',company,0 from draft_fixture union all select outside,project,'Other company',company_other,2 from draft_fixture;
insert into public.tasks(id,project_id,parent_task_id,name,progress,display_order) select task,project,root,'Task',10,1 from draft_fixture;
insert into public.task_reviews(id,project_id,review_date,closed,name,entries)
select review,project,'2026-12-20',true,'設計レビュー',jsonb_build_object(task::text,jsonb_build_object('name','Task','memo','Assigned memo','status','in_progress','progress',10),
  outside::text,jsonb_build_object('name','Other company','memo','Hidden memo','status','not_started','progress',0)) from draft_fixture;
select set_config('request.jwt.claim.sub',owner::text,true) from draft_fixture;
set local role authenticated;
select public.manage_vendor_links(project,'issue',jsonb_build_object('contact_id',contact,'company_id',company,'expires_at',now()+interval '30 days','token_hash',repeat('a',64))) from draft_fixture;
select public.manage_vendor_links(project,'issue',jsonb_build_object('contact_id',contact_other,'company_id',company_other,'expires_at',now()+interval '30 days','token_hash',repeat('c',64))) from draft_fixture;
do $$ begin
  begin perform public.vendor_guest_draft_action(repeat('b',64),'read','{}'); raise exception 'FAIL authenticated draft RPC'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
select public.open_vendor_guest(repeat('a',64),'guest-draft@example.invalid',repeat('b',64));
select public.open_vendor_guest(repeat('c',64),'guest-draft-other@example.invalid',repeat('d',64));
create function pg_temp.draft_act(action text,data jsonb default '{}') returns jsonb language sql as $$
  select public.vendor_guest_draft_action(repeat('b',64),action,data||jsonb_build_object('link_hash',repeat('a',64))) $$;
do $$ declare f record; r jsonb; original_version integer; v integer; begin
  select * into f from draft_fixture;
  select version into original_version from public.tasks where id=f.task;
  r:=pg_temp.draft_act('read');
  if r->>'draft_count'<>'0' or not exists(select 1 from jsonb_array_elements(r->'tasks') x where x->>'id'=f.task::text and x->>'editable'='true')
    or exists(select 1 from jsonb_array_elements(r->'tasks') x where x->>'id'=f.root::text and x->>'editable'='true') then raise exception 'FAIL draft access'; end if;
  if not exists(select 1 from jsonb_array_elements(r->'reviews') x where x->>'id'=f.review::text and x->>'name'='設計レビュー') then raise exception 'FAIL guest meeting name'; end if;
  if r::text like '%Hidden memo%' or r::text not like '%Assigned memo%' then raise exception 'FAIL review scope'; end if;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',0,'kind','update','payload',jsonb_build_object('id',f.task,'version',original_version,'progress',40,'status','in_progress')));
  if r->>'draft_count'<>'1' or (select progress from public.tasks where id=f.task)<>10
    or not exists(select 1 from jsonb_array_elements(r->'tasks') x where x->>'id'=f.task::text and x->>'progress'='40') then raise exception 'FAIL staged progress'; end if;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',1,'kind','create','payload',jsonb_build_object('id',f.new_task,'parent_task_id',f.root,'name','Draft child')));
  if exists(select 1 from public.tasks where id=f.new_task) or not exists(select 1 from jsonb_array_elements(r->'tasks') x where x->>'id'=f.new_task::text) then raise exception 'FAIL staged create'; end if;
  select (x->>'version')::integer into v from jsonb_array_elements(r->'tasks') x where x->>'id'=f.new_task::text;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',2,'kind','update','payload',jsonb_build_object('id',f.new_task,'version',v,'name','Edited draft child')));
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',3,'kind','review_comment','payload',jsonb_build_object('id',f.comment,'task_id',f.task,'review_id',f.review,'comment','Progress note')));
  if exists(select 1 from public.vendor_review_comments where id=f.comment) or r->>'draft_count'<>'4' or r::text not like '%Progress note%' then raise exception 'FAIL draft comment isolation'; end if;
  begin perform pg_temp.draft_act('confirm','{"version":4}'); raise exception 'FAIL outside request confirm'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.draft_act('stage',jsonb_build_object('version',4,'kind','review_comment','payload',jsonb_build_object('task_id',f.outside,'review_id',f.review,'comment','Forbidden'))); raise exception 'FAIL foreign task comment'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.draft_act('stage',jsonb_build_object('version',0,'kind','review_comment','payload',jsonb_build_object('task_id',f.task,'comment','Stale'))); raise exception 'FAIL stale draft'; exception when serialization_failure then null; end;
  r:=public.vendor_guest_draft_action(repeat('d',64),'read',jsonb_build_object('link_hash',repeat('c',64)));
  if r::text like '%Assigned memo%' or r::text like '%Progress note%' or r->>'draft_count'<>'0' then raise exception 'FAIL other guest isolation'; end if;
  if (pg_temp.draft_act('read')->>'draft_count')::integer<>4 then raise exception 'FAIL durable drafts'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from draft_fixture;
set local role authenticated;
select public.create_vendor_update_request(project,'Open request',array[company]) from draft_fixture;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ declare f record; r jsonb; request uuid; begin
  select * into f from draft_fixture;
  select id into request from public.vendor_update_recipients where project_id=f.project and company_id=f.company and status='pending';
  begin perform pg_temp.draft_act('complete',jsonb_build_object('version',4,'id',request)); raise exception 'FAIL completion with drafts'; exception when invalid_parameter_value then null; end;
  r:=pg_temp.draft_act('confirm','{"version":4}');
  if r->>'draft_count'<>'0' or (select progress from public.tasks where id=f.task)<>40
    or (select name from public.tasks where id=f.new_task)<>'Edited draft child'
    or (select comment from public.vendor_review_comments where id=f.comment)<>'Progress note'
    or (select recipient_id from public.vendor_review_comments where id=f.comment)<>request then raise exception 'FAIL confirm'; end if;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',5,'kind','review_comment','payload',jsonb_build_object('id',f.comment,'task_id',f.task,'review_id',f.review,'comment','Revised')));
  if (select comment from public.vendor_review_comments where id=f.comment)<>'Progress note' then raise exception 'FAIL premature correction'; end if;
  perform pg_temp.draft_act('confirm','{"version":6}');
  if (select comment from public.vendor_review_comments where id=f.comment)<>'Revised' then raise exception 'FAIL correction'; end if;
  perform pg_temp.draft_act('complete',jsonb_build_object('version',7,'id',request));
  if (select status from public.vendor_update_recipients where id=request)<>'completed' then raise exception 'FAIL notify complete'; end if;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',7,'kind','update','payload',jsonb_build_object('id',f.task,'version',(select version from public.tasks where id=f.task),'progress',50)));
  if r->>'draft_count'<>'1' or (select progress from public.tasks where id=f.task)<>40 then raise exception 'FAIL new draft after completion'; end if;
  perform pg_temp.draft_act('discard','{"version":8}');
  if (pg_temp.draft_act('read')->>'draft_count')::integer<>0 then raise exception 'FAIL discard'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',owner::text,true) from draft_fixture;
set local role authenticated;
select public.create_vendor_update_request(project,'Second window',array[company]) from draft_fixture;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$ declare f record; r jsonb; begin
  select * into f from draft_fixture;
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',9,'kind','update','payload',jsonb_build_object('id',f.task,'version',(select version from public.tasks where id=f.task),'progress',55)));
  r:=pg_temp.draft_act('stage',jsonb_build_object('version',10,'kind','update','payload',jsonb_build_object('id',f.new_task,'version',(select version from public.tasks where id=f.new_task),'name','Conflict candidate')));
  update public.tasks set name='Concurrent update',version=version+1 where id=f.new_task;
  begin perform pg_temp.draft_act('confirm','{"version":11}'); raise exception 'FAIL conflict confirm'; exception when serialization_failure then null; end;
  if (select progress from public.tasks where id=f.task)<>40 or (select name from public.tasks where id=f.new_task)<>'Concurrent update' then raise exception 'FAIL partial confirmation'; end if;
  r:=pg_temp.draft_act('read');
  if r->>'draft_count'<>'2' or r->>'draft_error' is null then raise exception 'FAIL preserved conflicting draft'; end if;
  perform pg_temp.draft_act('discard','{"version":11}');
end $$;
reset role;
select set_config('request.jwt.claim.sub',viewer::text,true) from draft_fixture;
set local role authenticated;
do $$ begin
  if (select count(*) from public.vendor_review_comments where project_id=(select project from draft_fixture))<>1 then raise exception 'FAIL internal comment read'; end if;
  begin update public.vendor_review_comments set comment='Forbidden' where id=(select comment from draft_fixture); raise exception 'FAIL viewer edit'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
