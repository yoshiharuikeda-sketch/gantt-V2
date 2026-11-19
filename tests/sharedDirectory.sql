-- Run after 027. The entire transaction, including test Auth accounts, rolls back.
begin;
create temp table shared_fixture as select gen_random_uuid() a,gen_random_uuid() b,gen_random_uuid() vendor,
  gen_random_uuid() stranger,gen_random_uuid() newcomer,gen_random_uuid() stranger_project,gen_random_uuid() project,gen_random_uuid() company,
  gen_random_uuid() anchor,gen_random_uuid() child;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'shared-fixture-'||id::text||'@example.invalid','{}',case when id=f.newcomer then null else now() end
from shared_fixture f cross join lateral unnest(array[f.a,f.b,f.vendor,f.stranger,f.newcomer]) id;
insert into public.member_directory(owner_id,name,email,kind)
select f.a,'Initial staff',lower(u.email),'internal' from shared_fixture f join auth.users u on u.id=f.a;
grant select on shared_fixture to authenticated,service_role;
select set_config('request.jwt.claim.sub',a::text,true) from shared_fixture;
set local role authenticated;
do $$ declare f record; email_b text; begin select * into f from shared_fixture;
  if not public.is_directory_staff() then raise exception 'FAIL initial staff'; end if;
  if exists(select 1 from public.project_members where user_id=f.a) then raise exception 'FAIL fixture needs no projects'; end if;
  email_b:='shared-fixture-'||f.b::text||'@example.invalid';
  perform public.save_member_directory(jsonb_build_object('name','Another staff','email',email_b,'kind','internal'));
end $$;
reset role;
select set_config('request.jwt.claim.sub',b::text,true) from shared_fixture;
set local role authenticated;
do $$ declare f record; c jsonb; begin select * into f from shared_fixture;
  if not public.is_directory_staff() then raise exception 'FAIL staff without project'; end if;
  if not exists(select 1 from public.member_directory where owner_id=f.a and kind='internal') then raise exception 'FAIL shared read'; end if;
  c:=public.save_member_directory(jsonb_build_object('name','Vendor by B','email','shared-fixture-'||f.vendor::text||'@example.invalid','kind','external'));
  if (c->>'owner_id')::uuid<>f.b then raise exception 'FAIL creator'; end if;
  perform public.save_member_directory(jsonb_build_object('name','Future colleague','email','shared-fixture-'||f.newcomer::text||'@example.invalid','kind','internal'));
end $$;
reset role;
-- Public registration, unconfirmed mail and editable profile metadata are not staff enrollment.
select set_config('request.jwt.claim.sub',vendor::text,true) from shared_fixture;
set local role authenticated;
do $$ declare f record; begin select * into f from shared_fixture;
  if public.is_directory_staff() or exists(select 1 from public.member_directory) then raise exception 'FAIL vendor read'; end if;
  begin perform public.save_member_directory(jsonb_build_object('name','Self promotion','email','shared-fixture-'||f.vendor::text||'@example.invalid','kind','internal')); raise exception 'FAIL vendor promotion'; exception when insufficient_privilege then null; end;
  begin insert into public.member_directory(owner_id,name,email,kind) values(f.vendor,'Self','self-promote@example.invalid','internal'); raise exception 'FAIL direct promotion'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update auth.users set raw_user_meta_data='{"internal":true,"role":"owner"}' where id=(select stranger from shared_fixture);
insert into public.projects(id,name,owner_id) select stranger_project,'Stranger-owned fixture',stranger from shared_fixture;
insert into public.project_members(project_id,user_id,role) select stranger_project,stranger,'owner' from shared_fixture;
select set_config('request.jwt.claim.sub',stranger::text,true) from shared_fixture;
set local role authenticated;
do $$ begin if public.is_directory_staff() then raise exception 'FAIL self-created project enrolled staff'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub',newcomer::text,true) from shared_fixture;
set local role authenticated;
do $$ begin if public.is_directory_staff() then raise exception 'FAIL unconfirmed email'; end if; end $$;
reset role;
update auth.users set email_confirmed_at=now() where id=(select newcomer from shared_fixture);
select set_config('request.jwt.claim.sub',newcomer::text,true) from shared_fixture;
set local role authenticated;
do $$ begin if not public.is_directory_staff() then raise exception 'FAIL confirmed colleague without project'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub',a::text,true) from shared_fixture;
set local role authenticated;
do $$ declare f record; c public.member_directory; result jsonb; begin select * into f from shared_fixture;
  select * into c from public.member_directory where email='shared-fixture-'||f.vendor::text||'@example.invalid';
  perform public.save_member_directory(jsonb_build_object('id',c.id,'name','Edited by A'));
  if not exists(select 1 from public.member_directory where id=c.id and name='Edited by A' and owner_id=f.b) then raise exception 'FAIL cross-creator edit'; end if;
  perform public.save_member_directory(jsonb_build_object('id',c.id,'active',false));
  result:=public.import_member_directory(jsonb_build_array(jsonb_build_object('name','CSV update','email',c.email,'kind','external','company_name','Shared company')),'update');
  if (result->>'count')::integer<>1 or not exists(select 1 from public.member_directory where id=c.id and owner_id=f.b and name='CSV update' and not active) then raise exception 'FAIL global CSV update or disabled preservation'; end if;
  result:=public.import_member_directory(jsonb_build_array(jsonb_build_object('name','Should skip','email',c.email,'kind','external')),'skip');
  if (result->>'skipped')::integer<>1 then raise exception 'FAIL shared CSV skip'; end if;
  begin update public.member_directory set owner_id=f.a where id=c.id; raise exception 'FAIL creator overwrite'; exception when insufficient_privilege then null; end;
  perform public.save_member_directory(jsonb_build_object('id',c.id,'active',true));
end $$;
reset role;
-- Project owner A can use a contact created by B, without granting B project access.
insert into public.projects(id,name,owner_id) select project,'Shared directory fixture',a from shared_fixture;
insert into public.project_members(project_id,user_id,role) select project,a,'owner' from shared_fixture;
insert into public.project_vendor_companies(id,project_id,name) select company,project,'Shared fixture company' from shared_fixture;
insert into public.tasks(id,project_id,name,assigned_company_id) select anchor,project,'Assigned root',company from shared_fixture;
insert into public.tasks(id,project_id,parent_task_id,name) select child,project,anchor,'Child' from shared_fixture;
select set_config('request.jwt.claim.sub',a::text,true) from shared_fixture;
set local role authenticated;
select public.manage_vendor_links(project,'issue',jsonb_build_object('contact_id',(select id from public.member_directory where email='shared-fixture-'||f.vendor::text||'@example.invalid'),
  'company_id',company,'expires_at',now()+interval '1 day','token_hash',repeat('1',64))) from shared_fixture f;
reset role;
select set_config('request.jwt.claim.sub',b::text,true) from shared_fixture;
set local role authenticated;
do $$ declare f record; begin select * into f from shared_fixture;
  if public.is_project_member(f.project,auth.uid()) then raise exception 'FAIL directory granted project access'; end if;
  begin perform public.manage_vendor_links(f.project,'list'); raise exception 'FAIL other project links'; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.tasks where project_id=f.project) then raise exception 'FAIL project task leakage'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
select public.open_vendor_guest(repeat('1',64),'shared-fixture-'||vendor::text||'@example.invalid',repeat('2',64)) from shared_fixture;
do $$ declare result jsonb; begin
  result:=public.vendor_guest_action(repeat('2',64),'read',jsonb_build_object('link_hash',repeat('1',64)));
  if jsonb_array_length(result->'tasks')<>2 then raise exception 'FAIL guest access to contact created by different staff'; end if;
end $$;
reset role;
-- Revocation is checked independently of project membership, and last staff is protected.
select set_config('request.jwt.claim.sub',a::text,true) from shared_fixture;
set local role authenticated;
select public.save_member_directory(jsonb_build_object('id',d.id,'active',false)) from public.member_directory d,shared_fixture f
  where d.email in ('shared-fixture-'||f.b::text||'@example.invalid','shared-fixture-'||f.newcomer::text||'@example.invalid');
reset role;
select set_config('request.jwt.claim.sub',b::text,true) from shared_fixture;
set local role authenticated;
do $$ begin if public.is_directory_staff() or exists(select 1 from public.member_directory) then raise exception 'FAIL revoked staff read'; end if;
  begin perform public.import_member_directory('[{"name":"No","email":"no@example.invalid","kind":"external"}]','skip'); raise exception 'FAIL revoked staff import'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',a::text,true) from shared_fixture;
set local role authenticated;
-- Last-staff protection is tested only when there are no unrelated staff fixtures.
do $$ declare f record; mine uuid; begin select * into f from shared_fixture;
  if (select count(*) from public.member_directory d where d.kind='internal' and d.active)=1 then
    select id into mine from public.member_directory where email='shared-fixture-'||f.a::text||'@example.invalid';
    begin perform public.save_member_directory(jsonb_build_object('id',mine,'active',false)); raise exception 'FAIL last staff disabled'; exception when insufficient_privilege then null; end;
  end if;
end $$;
reset role;
rollback;
